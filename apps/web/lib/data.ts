import "server-only";
import { cache } from "react";
import * as files from "./files";
import { answer, normalize, repoSlug, webUrl } from "./normalize";
import type { Answer, BoardRow, Feed, Filters, Hit, Profile, RecordDetail, RecordSummary, Ref, Scoreboard, Status } from "./types";

/**
 * Every page reads through here. The registry answers first; if it is not
 * running, the same questions are answered from the `records/` folder.
 */

const BASE = (process.env.CAIRN_API ?? "http://127.0.0.1:8787").replace(/\/+$/, "");
/** After a failed call, go straight to the folder for a while instead of waiting on every page. */
const REST_MS = 5000;
let downUntil = 0;

type Raw = Record<string, unknown>;
class Missing extends Error {}

async function api(path: string): Promise<Raw> {
  if (Date.now() < downUntil) throw new Error("registry is resting");
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { cache: "no-store", signal: AbortSignal.timeout(2500) });
  } catch (err) {
    downUntil = Date.now() + REST_MS;
    throw err;
  }
  if (res.status === 404) throw new Missing(path);
  if (!res.ok) throw new Error(`registry answered ${res.status}`);
  return (await res.json()) as Raw;
}

async function either<T>(live: () => Promise<T>, still: () => T): Promise<T> {
  try {
    return await live();
  } catch {
    return still();
  }
}

const rows = (v: unknown): RecordSummary[] => (Array.isArray(v) ? v.map((r) => normalize(r)).filter((r): r is RecordSummary => r !== null) : []);
const text = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const count = (v: unknown): number => (typeof v === "number" ? v : 0);
const query = (o: Record<string, string | undefined>) => new URLSearchParams(Object.entries(o).filter((e): e is [string, string] => Boolean(e[1]))).toString();

/** Whether a registry is running, and whether it can check answers. */
export const registry = cache(async (): Promise<{ live: boolean; canVerify: boolean }> => {
  try {
    const h = await api("/health");
    return { live: h.ok === true, canVerify: h.can_run_checks === true };
  } catch {
    return { live: false, canVerify: false };
  }
});

/** The registry's cards are short. This has the change, the proof and the failing output too. */
const full = cache(async (id: string): Promise<RecordDetail | null> => {
  const d = await api(`/records/${encodeURIComponent(id)}`);
  const base = normalize(d);
  if (!base) return null;
  const names = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  return {
    ...base,
    instruction: text(d.instruction) ?? "",
    patch: text(d.change_patch),
    answers: (Array.isArray(d.answers) ? d.answers.map(answer) : []).filter((a): a is Answer => a !== null),
    files: names(d.files),
    withheld: names(d.withheld),
    logs: {},
  };
});

export const getRecord = cache(async (id: string): Promise<RecordDetail | null> => {
  try {
    const record = await full(id);
    if (record && record.files.some((f) => f.startsWith("proof/"))) {
      // Logs are part of the task, so they arrive only once it is open to everyone.
      const task = await api(`/records/${encodeURIComponent(id)}/task`).catch(() => null);
      const all = (task?.files ?? {}) as Record<string, unknown>;
      record.logs = Object.fromEntries(Object.entries(all).filter((e): e is [string, string] => e[0].startsWith("proof/") && typeof e[1] === "string"));
    }
    return record;
  } catch (err) {
    return err instanceof Missing ? null : files.get(id);
  }
});

export const listRecords = cache(async (status?: Status, language?: string): Promise<RecordSummary[]> =>
  either(
    async () => {
      const out: RecordSummary[] = [];
      for (let offset = 0; offset < 1000; offset += 100) {
        const page = await api(`/records?${query({ status, language, limit: "100", offset: String(offset) })}`);
        out.push(...rows(page.records));
        if (offset + 100 >= count(page.total)) break;
      }
      return out;
    },
    () => files.list({ status, language }),
  ),
);

/** Adds what a short card leaves out, for the few records a page shows in full. */
export async function withDetail(records: RecordSummary[]): Promise<RecordDetail[]> {
  const all = await Promise.all(records.map((r) => getRecord(r.id)));
  return all.filter((r): r is RecordDetail => r !== null);
}

export interface Totals {
  verified: number;
  open: number;
  rejected: number;
  repos: number;
  /** Every time the engine has run a check, on any record. */
  runs: number;
}

const TOTALS_MS = 60_000;
let totals: { at: number; value: Promise<Totals> } | null = null;

/** Counts for the home page. Runs live inside each record, so they are read at most once a minute. */
export function getTotals(): Promise<Totals> {
  if (totals && Date.now() - totals.at < TOTALS_MS) return totals.value;
  const value = (async () => {
    const all = await listRecords();
    const full = await withDetail(all);
    const of = (s: Status) => all.filter((r) => r.status === s).length;
    return {
      verified: of("verified"),
      open: of("open"),
      rejected: of("rejected"),
      repos: new Set(all.filter((r) => r.status === "verified").map((r) => r.repoUrl)).size,
      runs: full.reduce((n, r) => n + (r.proof?.runs.length ?? 0), 0),
    };
  })();
  totals = { at: Date.now(), value };
  value.catch(() => {
    totals = null;
  });
  return value;
}

export async function searchRecords(q: string, filters: Filters = {}): Promise<Hit[]> {
  if (!q.trim()) return (await listRecords(filters.status, filters.language)).map((r) => ({ ...r, matched: [] }));
  return either(
    async () => {
      const found = await api(`/search?${query({ q: q.slice(0, 4000), ...filters, limit: "50" })}`);
      const cards = (Array.isArray(found.results) ? found.results : []).flatMap((raw: Raw) => {
        const r = normalize(raw);
        return r ? [r] : [];
      });
      // Cards leave the output out, so fetch it for the best matches to show the line that matched.
      const words = files.tokens(q);
      return Promise.all(
        cards.map(async (r, i) => {
          const failure = i < 10 ? ((await getRecord(r.id))?.failure ?? null) : null;
          return { ...r, matched: files.matchedLines(failure, words) };
        }),
      );
    },
    () => files.search(q, filters),
  );
}

export const getProfile = cache(async (handle: string): Promise<Profile | null> => {
  const refs = (v: unknown): Ref[] =>
    (Array.isArray(v) ? v : []).map((r: Raw) => ({
      id: String(r.id),
      title: String(r.title),
      repoName: repoSlug(String(r.repo ?? "")),
      status: r.status as Status,
      at: String(r.at ?? ""),
    }));
  try {
    const p = await api(`/profiles/${encodeURIComponent(handle)}`);
    const a = (p.attempts ?? {}) as Raw;
    return {
      handle: String(p.handle),
      machine: p.machine === true || p.kind === "machine",
      url: webUrl(p.url),
      contributions: refs(p.contributions),
      solves: refs(p.solves),
      asks: refs(p.asks),
      attempts: { total: count(a.total), verified: count(a.verified), rejected: count(a.rejected) },
    };
  } catch (err) {
    return err instanceof Missing ? null : files.profile(handle);
  }
});

export const getScoreboard = cache(async (): Promise<Scoreboard> =>
  either(
    async () => {
      const s = await api("/scoreboard");
      const board = (v: unknown): BoardRow[] =>
        (Array.isArray(v) ? v : []).map((r: Raw) => ({
          rank: count(r.rank),
          name: String(r.name),
          solves: count(r.solves),
          attempts: count(r.attempts),
          lastSolvedAt: text(r.last_solved_at),
        }));
      return {
        solvers: board(s.solvers),
        harnesses: board(s.harnesses),
        models: board(s.models),
        agents: board(s.agents),
        contributors: (Array.isArray(s.contributors) ? s.contributors : []).map((c: Raw) => ({ name: String(c.name), records: count(c.records), machine: c.kind === "machine" || c.machine === true })),
        openRecords: count(s.open_records),
      };
    },
    files.scoreboard,
  ),
);

export const getFeed = cache(async (): Promise<Feed> =>
  either(async () => {
    const f = await api("/feed");
    return { fresh: rows(f.fresh), free: rows(f.free) };
  }, files.feed),
);

/** Sends an ask or an answer to the registry, and passes its own words back when it refuses. */
export async function send(path: string, body: unknown): Promise<{ ok: true; data: Raw } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${BASE}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as Raw;
    if (res.ok) return { ok: true, data };
    return { ok: false, error: text(data.error) ?? `The registry answered ${res.status}.` };
  } catch {
    return { ok: false, error: "The registry is not running, so nothing was sent. Start it, then try again." };
  }
}

export interface Question {
  status: "queued" | "checking" | "open" | "already_open" | "rejected" | "error";
  recordId: string | null;
  reason: string | null;
}

/** A question on its way in: the registry first makes sure that its check really fails. */
export async function getQuestion(id: string): Promise<Question | null> {
  try {
    const q = await api(`/questions/${encodeURIComponent(id)}`);
    return { status: q.status as Question["status"], recordId: text(q.record_id), reason: text((q.rejection as Raw | null)?.message) ?? text(q.error) };
  } catch {
    return null;
  }
}
