import { createHash, timingSafeEqual } from "node:crypto";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { type CaptureInput, captureSchema, contributorSchema, harnessSchema, isSafeRelativePath, modelSchema, patchPaths, scanSecrets, WINDOW_DAYS } from "@cairn/format";
import { Desk, type Engine } from "./desk.ts";
import { harborDataset, publicFiles, split } from "./feed.ts";
import { people, profile, scoreboard } from "./people.ts";
import { type Answer, inWindow, repoSlug } from "./record.ts";
import { passes, SearchIndex } from "./search.ts";
import type { Store, StoredRecord } from "./store.ts";

export interface AppOptions {
  store: Store;
  /** Null when no engine is available: reading still works, asking and answering say why they cannot. */
  engine: Engine | null;
  /** Keys that open the fresh feed. With none set, nobody can export it over HTTP. */
  buyerKeys?: string[];
  /** Browser origins allowed to write. Reads are open to every origin. */
  webOrigins?: string[];
  /** Hostnames this server answers to, a guard against DNS rebinding. Empty allows any. */
  hosts?: string[];
}

const MAX_BODY = 2_000_000;
const PUBLIC_HOSTS = new Set(["github.com", "gitlab.com", "codeberg.org", "bitbucket.org"]);

const handle = contributorSchema.shape.handle;
const env = captureSchema.shape.environment.shape;
const text = (max: number) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((v) => v?.trim() || null);

const repoUrl = z.string().transform((value, ctx) => {
  const url = URL.canParse(value) ? new URL(value) : null;
  const path = url?.pathname.replace(/\/+$/, "").replace(/\.git$/, "") ?? "";
  const plain = url && url.protocol === "https:" && !url.username && !url.password && !url.port && !url.search && !url.hash;
  if (plain && PUBLIC_HOSTS.has(url.hostname) && /^(?:\/[A-Za-z0-9_][\w.-]*){2,4}$/.test(path)) return `https://${url.hostname}${path}`;
  ctx.addIssue({ code: "custom", message: "give the https URL of a public repo on GitHub, GitLab, Codeberg or Bitbucket" });
  return z.NEVER;
});

/** A change that stays inside the repo and adds no links, or the reason it cannot be used. */
const patch = z
  .string()
  .min(1)
  .max(MAX_BODY)
  .superRefine((value, ctx) => {
    const paths = patchPaths(value);
    const outside = paths.find((path) => !isSafeRelativePath(path));
    if (paths.length === 0) ctx.addIssue({ code: "custom", message: "send the change as a git diff" });
    else if (outside !== undefined) ctx.addIssue({ code: "custom", message: `${outside} is outside the project` });
    // Lines inside a hunk start with a space, + or -, so this only sees headers.
    else if (/^(?:new file mode|new mode) 120000/m.test(value)) ctx.addIssue({ code: "custom", message: "a change may not add a symbolic link" });
  });

/** A question, flat for callers. It becomes a capture with no `after`. */
const AskBody = z.object({
  title: captureSchema.shape.title,
  problem: text(20_000),
  repo: repoUrl,
  commit: z.string().trim().toLowerCase().pipe(captureSchema.shape.repo.shape.commit),
  check: captureSchema.shape.check.shape.command,
  language: env.language,
  runtime: env.runtime,
  package_manager: env.package_manager,
  workdir: env.workdir,
  install: env.install,
  setup: env.setup,
  tags: captureSchema.shape.tags,
  /** Edits on top of the commit, as a git diff, if the check does not fail on the commit itself. */
  before: patch.nullish().transform((v) => v ?? null),
  handle,
});

/** What `cairn share` sends: a capture, and the diffs it names. Without `after.patch` it is a question. */
const ShareBody = z
  .object({
    capture: captureSchema.extend({ repo: z.strictObject({ url: repoUrl, commit: captureSchema.shape.repo.shape.commit }) }),
    files: z.strictObject({
      "before.patch": patch.optional(),
      // Empty when the fix was to go back to the commit.
      "after.patch": z.union([z.literal(""), patch]).optional(),
    }),
  })
  .superRefine(({ capture, files }, ctx) => {
    const issue = (path: string[], message: string) => ctx.addIssue({ code: "custom", path, message });
    for (const side of ["before", "after"] as const) {
      const name = `${side}.patch` as const;
      const state = capture[side];
      if (state !== null && !("patch" in state && state.patch === name)) issue(["capture", side], `must be null or name ${name}`);
      else if ((state !== null) !== (files[name] !== undefined)) issue(["files", name], `must be sent when capture.${side} names it, and only then`);
    }
    // Mined and machine-filed records come in through Git, where someone reviews them.
    const kind = capture.after ? "session" : "ask";
    if (capture.source.kind !== kind) issue(["capture", "source", "kind"], `must be ${kind}`);
    if (Date.parse(capture.created_at) > Date.now() + 5 * 60_000) issue(["capture", "created_at"], "is in the future");
  });

const count = z.number().int().nonnegative().nullable().default(null);
const AnswerBody = z.object({
  handle,
  patch,
  harness: harnessSchema.nullish().transform((v) => v ?? null),
  model: modelSchema.nullish().transform((v) => v ?? null),
  note: text(4000),
  difficulty: z
    .object({ tool_calls: count, cost_usd: z.number().nonnegative().nullable().default(null), minutes: z.number().nonnegative().nullable().default(null), human_nudges: count })
    .nullish()
    .transform((v) => v ?? null),
});

export function createApp(options: AppOptions) {
  const { store } = options;
  const index = new SearchIndex(store);
  const desk = options.engine ? new Desk(store, options.engine) : null;
  const needDesk = (): Desk => {
    if (!desk) throw new HTTPException(503, { message: "This registry has no engine, so it cannot run checks." });
    return desk;
  };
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
  app.use(bodyLimit({ maxSize: 3 * MAX_BODY, onError: (c) => c.json({ error: "That is too large. A change can be 2 MB at most." }, 413) }));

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
    return c.json({ ok: true, records: all.length, can_run_checks: desk !== null, unreadable: store.problems });
  });

  app.get("/records", (c) => {
    const { status, language, repo, handle: who } = c.req.query();
    const { limit, offset } = page(c);
    const rows = store.all().filter((s) => passes(s, { status, language, repo }) && (!who || s.record.contributor.handle.toLowerCase() === who.toLowerCase()));
    return c.json({ total: rows.length, limit, offset, records: rows.slice(offset, offset + limit).map(summary) });
  });

  app.get("/records/:id", (c) => {
    const s = find(c);
    const { files, withheld } = publicFiles(store, s);
    return c.json({
      ...s.record,
      ...summary(s),
      instruction: s.instruction,
      change_patch: store.change(s.record.id),
      answers: s.answers,
      files: Object.keys(files),
      withheld,
    });
  });

  // The runnable task. Inside the window this is the paid part.
  app.get("/records/:id/task", (c) => {
    const { record } = find(c);
    if (inWindow(record) && !isBuyer(c)) {
      return c.json({ error: "This task is in its 90-day window. The write-up is free now, and the task opens to everyone later.", opens_at: record.window_until }, 403);
    }
    return c.json({ id: record.id, files: store.files(record.id) });
  });

  app.get("/search", (c) => {
    const { q = "", language, repo, status } = c.req.query();
    const hits = index.search(q, { language, repo, status, limit: page(c).limit });
    return c.json({ query: q, total: hits.length, results: hits.map(({ id, ...hit }) => ({ ...summary(store.get(id)!), ...hit })) });
  });

  app.post("/records", async (c) => {
    const { capture, files } = await parse(c, ShareBody);
    const { title, problem, check, environment, source } = capture;
    refuseSecrets([title, problem, check.command, environment.install, ...environment.setup, source.url, ...Object.values(files)].join("\n"));
    const { question, done } = needDesk().ask(capture, files["before.patch"] ?? null, files["after.patch"] ?? null);
    if (c.req.query("wait") === "1") return c.json(await done);
    return c.json(question, 202, { location: `/questions/${question.id}` });
  });

  app.post("/ask", async (c) => {
    const body = await parse(c, AskBody);
    refuseSecrets([body.title, body.problem, body.check, body.before].join("\n"));
    const capture: CaptureInput = {
      format: "cairn.capture/1",
      title: body.title,
      problem: body.problem,
      repo: { url: body.repo, commit: body.commit },
      environment: { language: body.language, runtime: body.runtime, package_manager: body.package_manager, workdir: body.workdir, install: body.install, setup: body.setup },
      check: { command: body.check },
      contributor: { handle: body.handle },
      source: { kind: "ask" },
      tags: body.tags,
      created_at: new Date().toISOString(),
    };
    const { question, done } = needDesk().ask(capture, body.before);
    if (c.req.query("wait") === "1") return c.json(await done);
    return c.json(question, 202, { location: `/questions/${question.id}` });
  });

  // A question or a shared fix before it is a record: the engine is still running its check.
  app.get("/questions/:id", (c) => {
    const question = desk?.question(c.req.param("id"));
    if (!question) throw new HTTPException(404, { message: "No question with that id. Ask again if the registry restarted." });
    return c.json(question);
  });

  app.post("/records/:id/answers", async (c) => {
    const s = find(c);
    if (s.record.status !== "open") throw new HTTPException(409, { message: "This record is closed. An answer already passed." });
    const body = await parse(c, AnswerBody);
    refuseSecrets([body.patch, body.note, body.harness, body.model].join("\n"));
    const { answer, done } = needDesk().submit(s.record.id, body);
    if (c.req.query("wait") === "1") return c.json(await done);
    return c.json(answer, 202, { location: `/records/${s.record.id}/answers/${answer.id}` });
  });

  app.get("/records/:id/answers", (c) => c.json({ answers: find(c).answers }));

  app.get("/records/:id/answers/:answer", (c) => {
    const answer = find(c).answers.find((a: Answer) => a.id === c.req.param("answer"));
    if (!answer) throw new HTTPException(404, { message: "No answer with that id." });
    return c.json({ ...answer, patch: store.answerPatch(answer) });
  });

  app.get("/profiles", (c) => {
    const all = store.all();
    return c.json({ profiles: [...people(all).keys()].sort().map((h) => profile(all, h)) });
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
    return c.json({ window_days: WINDOW_DAYS, fresh: fresh.map(summary), free: free.map(summary) });
  });

  app.get("/feed/export", (c) => {
    const { fresh, free } = split(store.all());
    if (c.req.query("window") === "free") return c.json(harborDataset(store, free, "cairn-free", "Cairn records past their 90-day window, open to everyone."));
    if (!isBuyer(c)) throw new HTTPException(401, { message: "The fresh feed needs a buyer key. Records past 90 days are free at /feed/export?window=free." });
    return c.json(harborDataset(store, fresh, "cairn-fresh", "Cairn records from the last 90 days."));
  });

  return { app, desk };
}

/** The card every list shows: the record without its logs and output, plus what the registry knows. */
export function summary({ record, answers }: StoredRecord) {
  const { proof: _proof, failure: _failure, hardening: _hardening, ...card } = record;
  return { ...card, repo_name: repoSlug(record.repo.url), in_window: inWindow(record), answer_count: answers.length };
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

function refuseSecrets(sent: string): void {
  const rules = [...new Set(scanSecrets(sent).map((f) => f.rule))];
  if (rules.length) throw new HTTPException(422, { message: `This looks like it holds a secret (${rules.join(", ")}). Records are public, so remove it and send again.` });
}

function page(c: Context): { limit: number; offset: number } {
  const int = (name: string, fallback: number, max: number) => {
    const n = Number(c.req.query(name) ?? fallback);
    return Number.isInteger(n) && n >= 0 ? Math.min(n, max) : fallback;
  };
  return { limit: int("limit", 20, 100), offset: int("offset", 0, 1_000_000) };
}

const digest = (s: string) => createHash("sha256").update(s).digest();
