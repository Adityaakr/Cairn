import { createHash, timingSafeEqual } from "node:crypto";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { AnswerDesk, type Verifier } from "./answers.ts";
import { harborDataset, publicFiles, split } from "./feed.ts";
import { patchPaths } from "./patch.ts";
import { handles, profile, scoreboard } from "./people.ts";
import { type Answer, Difficulty, HANDLE, repoSlug, windowState } from "./record.ts";
import { passes, SearchIndex } from "./search.ts";
import { findSecrets } from "./secrets.ts";
import type { Store, StoredRecord } from "./store.ts";

export interface AppOptions {
  store: Store;
  /** Null when no engine is available: reading and asking still work, answering says why it cannot. */
  verify: Verifier | null;
  /** Keys that open the fresh feed. With none set, nobody can export it over HTTP. */
  buyerKeys?: string[];
  /** Browser origins allowed to write. Reads are open to every origin. */
  webOrigins?: string[];
  /** Hostnames this server answers to, a guard against DNS rebinding. Empty allows any. */
  hosts?: string[];
}

const MAX_BODY = 2_000_000;
const PUBLIC_HOSTS = new Set(["github.com", "gitlab.com", "codeberg.org", "bitbucket.org"]);

const line = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((s) => !/[\u0000-\u001f\u007f]/.test(s), "must be a single line");
const handle = z.string().trim().regex(HANDLE, "use letters, numbers and dashes, at most 39");

const repoUrl = z
  .string()
  .trim()
  .transform((s, ctx) => {
    try {
      const u = new URL(s);
      const path = u.pathname.replace(/\.git$/, "").replace(/\/+$/, "");
      if (u.protocol === "https:" && PUBLIC_HOSTS.has(u.hostname) && !u.username && !u.password && !u.port && /^(?:\/[A-Za-z0-9_][\w.-]*){2,4}$/.test(path)) {
        return `https://${u.hostname}${path}`;
      }
    } catch {
      // falls through to the same message
    }
    ctx.addIssue({ code: "custom", message: "give the https URL of a public repo on GitHub, GitLab, Codeberg or Bitbucket" });
    return z.NEVER;
  });

const AskBody = z.object({
  title: line(200),
  repo: repoUrl,
  commit: z.string().trim().regex(/^[a-f0-9]{40}$/i, "give the full 40-character commit").transform((s) => s.toLowerCase()),
  check: line(500),
  language: z.enum(["typescript", "python"], "v1 takes TypeScript and Python repos"),
  runtime: line(80).nullish().transform((v) => v ?? null),
  error: z.string().max(60_000).nullish().transform((v) => v?.trim() || null),
  details: z.string().max(20_000).nullish().transform((v) => v?.trim() || null),
  handle,
});

const AnswerBody = z.object({
  handle,
  patch: z.string().min(1).max(MAX_BODY),
  model: line(80).nullish().transform((v) => v ?? null),
  note: z.string().max(4000).nullish().transform((v) => v?.trim() || null),
  difficulty: Difficulty.nullish().transform((v) => v ?? null),
});

export function createApp(options: AppOptions) {
  const { store } = options;
  const index = new SearchIndex(store);
  const desk = options.verify ? new AnswerDesk(store, options.verify) : null;
  const keys = (options.buyerKeys ?? []).filter(Boolean).map(digest);
  const origins = options.webOrigins ?? [];
  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: "Something broke on our side." }, 500);
  });
  app.notFound((c) => c.json({ error: "Nothing lives at this address." }, 404));

  app.use(async (c, next) => {
    const host = (c.req.header("host") ?? "").replace(/:\d+$/, "").toLowerCase();
    if (options.hosts?.length && !options.hosts.includes(host)) throw new HTTPException(421, { message: "Unknown host." });
    await next();
  });
  const readCors = cors({ origin: "*", allowMethods: ["GET"], allowHeaders: ["authorization"] });
  const writeCors = cors({ origin: origins, allowMethods: ["POST"], allowHeaders: ["content-type"] });
  app.use((c, next) => {
    const method = c.req.method === "OPTIONS" ? c.req.header("access-control-request-method") : c.req.method;
    return (method === "POST" ? writeCors : readCors)(c, next);
  });
  // An answer makes this machine run code, so a page the user happens to visit
  // must not be able to send one. JSON forces a preflight; the origin settles it.
  app.on("POST", "*", async (c, next) => {
    const origin = c.req.header("origin");
    if (origin && !origins.includes(origin)) throw new HTTPException(403, { message: "This origin may not write." });
    if (!/^application\/json\b/i.test(c.req.header("content-type") ?? "")) throw new HTTPException(415, { message: "Send JSON." });
    await next();
  });
  app.use(bodyLimit({ maxSize: MAX_BODY + 100_000, onError: (c) => c.json({ error: "That is over the 2 MB limit." }, 413) }));

  const find = (c: Context): StoredRecord => {
    const stored = store.get(c.req.param("id") ?? "");
    if (!stored) throw new HTTPException(404, { message: "No record with that id." });
    return stored;
  };
  const isBuyer = (c: Context): boolean => {
    const given = c.req.header("authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!given) return false;
    const d = digest(given);
    return keys.some((k) => timingSafeEqual(k, d));
  };

  app.get("/health", (c) => {
    const all = store.all();
    return c.json({ ok: true, records: all.length, can_verify: desk !== null, unreadable: store.problems });
  });

  app.get("/records", (c) => {
    const { status, language, repo, handle: who } = c.req.query();
    const { limit, offset } = page(c);
    const rows = store.all().filter((s) => passes(s, { status, language, repo }) && (!who || s.record.contributor?.toLowerCase() === who.toLowerCase()));
    return c.json({ total: rows.length, limit, offset, records: rows.slice(offset, offset + limit).map(summary) });
  });

  app.get("/records/:id", (c) => {
    const s = find(c);
    const { files, withheld } = publicFiles(store, s);
    return c.json({ ...summary(s), record: s.record, instruction: s.instruction, change: store.change(s.record.id), answers: s.answers, files: Object.keys(files), withheld });
  });

  // The runnable task. Inside the window this is the paid part.
  app.get("/records/:id/task", (c) => {
    const s = find(c);
    const w = windowState(s.record);
    if (w.in_window && !isBuyer(c)) {
      return c.json({ error: "This task is in its 90-day window. The write-up is free now, and the task opens to everyone later.", opens_at: w.opens_at }, 403);
    }
    return c.json({ id: s.record.id, files: store.files(s.record.id) });
  });

  app.get("/search", (c) => {
    const { q = "", language, repo, status } = c.req.query();
    const hits = index.search(q, { language, repo, status, limit: page(c).limit });
    return c.json({ query: q, total: hits.length, results: hits.map(({ id, ...hit }) => ({ ...summary(store.get(id)!), ...hit })) });
  });

  app.post("/ask", async (c) => {
    const body = await parse(c, AskBody);
    refuseSecrets([body.title, body.check, body.error, body.details].join("\n"));
    const { stored, created } = store.createOpen(body);
    return c.json({ created, ...summary(stored) }, created ? 201 : 200);
  });

  app.post("/records/:id/answers", async (c) => {
    const s = find(c);
    if (s.record.status !== "open") throw new HTTPException(409, { message: "This record is closed. An answer already passed." });
    const body = await parse(c, AnswerBody);
    refuseSecrets([body.patch, body.note].join("\n"));
    try {
      patchPaths(body.patch);
    } catch (err) {
      throw new HTTPException(422, { message: `Cannot read that change: ${(err as Error).message}.` });
    }
    if (!desk) throw new HTTPException(503, { message: "This registry has no engine, so it cannot check answers." });
    const { answer, done } = desk.submit(s.record.id, body);
    if (c.req.query("wait") === "1") return c.json(await done);
    return c.json(answer, 202, { location: `/records/${s.record.id}/answers/${answer.id}` });
  });

  app.get("/records/:id/answers", (c) => c.json({ answers: find(c).answers }));

  app.get("/records/:id/answers/:answer", (c) => {
    const answer = find(c).answers.find((a: Answer) => a.id === c.req.param("answer"));
    if (!answer) throw new HTTPException(404, { message: "No answer with that id." });
    return c.json({ ...answer, patch: store.answerPatch(answer.record_id, answer.id) });
  });

  app.get("/profiles", (c) => {
    const all = store.all();
    return c.json({ profiles: handles(all).map((h) => profile(all, h)) });
  });

  app.get("/profiles/:handle", (c) => {
    const p = profile(store.all(), c.req.param("handle"));
    if (!p) throw new HTTPException(404, { message: "Nobody has used that handle yet." });
    return c.json(p);
  });

  app.get("/scoreboard", (c) => c.json(scoreboard(store.all())));

  // The catalogue is public, so a buyer can see what is in the window before paying.
  app.get("/feed", (c) => {
    const { fresh, free } = split(store.all());
    return c.json({ window_days: 90, fresh: fresh.map(summary), free: free.map(summary) });
  });

  app.get("/feed/export", (c) => {
    const { fresh, free } = split(store.all());
    if (c.req.query("window") === "free") return c.json(harborDataset(store, free, "cairn-free", "Cairn records past their 90-day window, open to everyone."));
    if (!isBuyer(c)) throw new HTTPException(401, { message: "The fresh feed needs a buyer key. Records past 90 days are free at /feed/export?window=free." });
    return c.json(harborDataset(store, fresh, "cairn-fresh", "Cairn records from the last 90 days."));
  });

  return { app, desk };
}

/** The card every list shows. Built from the record alone, with nulls where it is silent. */
export function summary(s: StoredRecord) {
  const r = s.record;
  const w = windowState(r);
  return {
    id: r.id,
    title: r.title,
    status: r.status,
    rejected_reason: r.rejected_reason,
    repo: r.repo,
    repo_name: repoSlug(r.repo),
    commit: r.commit,
    language: r.language,
    runtime: r.runtime,
    check: r.check,
    contributor: r.contributor,
    asked_by: r.asked_by,
    machine: r.machine,
    model: r.model,
    difficulty: r.difficulty,
    licence: r.licence,
    created_at: r.created_at,
    in_window: w.in_window,
    opens_at: w.opens_at,
    answer_count: s.answers.length,
  };
}

async function parse<T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw new HTTPException(400, { message: "That is not valid JSON." });
  }
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const message = result.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
  throw new HTTPException(422, { message });
}

function refuseSecrets(text: string): void {
  const found = findSecrets(text);
  if (found.length) throw new HTTPException(422, { message: `This looks like it holds a secret (${found.join(", ")}). Records are public, so remove it and send again.` });
}

function page(c: Context): { limit: number; offset: number } {
  const int = (name: string, fallback: number, max: number) => {
    const n = Number(c.req.query(name) ?? fallback);
    return Number.isInteger(n) && n >= 0 ? Math.min(n, max) : fallback;
  };
  return { limit: int("limit", 20, 100), offset: int("offset", 0, 1_000_000) };
}

const digest = (s: string) => createHash("sha256").update(s).digest();
