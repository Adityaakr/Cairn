import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { answer, normalize } from "./normalize";
import type { Answer, Feed, Filters, Hit, Profile, RecordDetail, RecordSummary, Ref, Scoreboard } from "./types";

/**
 * Reads records straight from a `records/` folder. The site falls back to this
 * when no registry answers, so a plain checkout still shows every record.
 */

const ID = /^[a-z0-9][a-z0-9._-]{0,119}$/i;
const MAX_FILE = 2_000_000;
/** What anyone may read on day one. The rest of the folder is the runnable task. */
const WRITE_UP = (path: string) => path === "record.json" || path === "instruction.md" || /^solution\/.+\.(?:patch|diff)$/.test(path);

export function recordsDir(): string {
  const set = process.env.CAIRN_RECORDS;
  if (set) return resolve(set);
  // `next` runs from apps/web, and a workspace script may run from the root.
  const near = join(/* turbopackIgnore: true */ process.cwd(), "../../records");
  return existsSync(near) ? near : join(/* turbopackIgnore: true */ process.cwd(), "records");
}

interface Entry {
  record: RecordSummary;
  answers: Answer[];
}

let cache: { dir: string; key: string; at: number; entries: Entry[] } | null = null;

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function readAnswers(root: string): Answer[] {
  const dir = join(root, "answers");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => answer(readJson(join(dir, f))))
    .filter((a): a is Answer => a !== null)
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
}

function entries(dir = recordsDir()): Entry[] {
  if (cache?.dir === dir && Date.now() - cache.at < 1000) return cache.entries;
  if (!existsSync(dir)) return [];
  const ids = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && ID.test(e.name) && existsSync(join(dir, e.name, "record.json")))
    .map((e) => e.name);
  const key = ids.map((id) => `${id}:${statSync(join(dir, id, "record.json")).mtimeMs}`).join("|");
  if (cache?.dir === dir && cache.key === key) {
    cache.at = Date.now();
    return cache.entries;
  }
  const found = ids
    .map((id): Entry | null => {
      const record = normalize(readJson(join(dir, id, "record.json")));
      return record && record.id === id ? { record, answers: readAnswers(join(dir, id)) } : null;
    })
    .filter((e): e is Entry => e !== null)
    .sort((a, b) => b.record.createdAt.localeCompare(a.record.createdAt) || a.record.id.localeCompare(b.record.id));
  cache = { dir, key, at: Date.now(), entries: found };
  return found;
}

const passes = (r: RecordSummary, f: Filters) => (!f.status || r.status === f.status) && (!f.language || r.language === f.language);

export function list(filters: Filters = {}): RecordSummary[] {
  return entries()
    .map((e) => e.record)
    .filter((r) => passes(r, filters));
}

export function get(id: string): RecordDetail | null {
  const entry = entries().find((e) => e.record.id === id);
  if (!entry) return null;
  const root = join(recordsDir(), id);
  const all: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const full = join(dir, name);
      const rel = relative(root, full).split(sep).join("/");
      const info = lstatSync(full);
      if (rel === "answers" || name === ".DS_Store" || info.isSymbolicLink()) continue;
      if (info.isDirectory()) walk(full);
      else if (info.size <= MAX_FILE) all.push(rel);
    }
  };
  walk(root);
  const open = all.filter((f) => !entry.record.inWindow || WRITE_UP(f));
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const patches = all.filter((f) => /^solution\/.+\.(?:patch|diff)$/.test(f));
  return {
    ...entry.record,
    instruction: all.includes("instruction.md") ? read("instruction.md") : "",
    patch: patches.length ? patches.map(read).join("\n") : null,
    answers: entry.answers,
    files: open,
    withheld: all.filter((f) => !open.includes(f)),
    logs: Object.fromEntries(open.filter((f) => /^proof\/.+\.log$/.test(f)).map((f) => [f, read(f)])),
  };
}

export const tokens = (s: string): string[] => [...new Set(s.toLowerCase().match(/[\p{L}\p{N}_]{2,}/gu) ?? [])];

/** Ranks by how many of the query's rarer words a record holds, with the title counting most. */
export function search(query: string, filters: Filters = {}): Hit[] {
  const pool = list(filters);
  const wanted = tokens(query).slice(0, 80);
  if (!wanted.length) return pool.map((r) => ({ ...r, matched: [] }));
  const docs = pool.map((record) => ({
    record,
    fields: [
      { weight: 3, words: new Set(tokens(record.title)) },
      { weight: 2, words: new Set(tokens(record.failure ?? "")) },
      { weight: 2, words: new Set(tokens([record.repoName, ...record.tags, record.rejection?.message ?? ""].join(" "))) },
      { weight: 1, words: new Set(tokens([record.check, record.language, record.runtime, ...(record.change?.paths ?? [])].join(" "))) },
    ],
  }));
  const has = (set: Set<string>, w: string) => set.has(w) || (w.length >= 4 && [...set].some((x) => x.startsWith(w)));
  const rarity = new Map(
    wanted.map((w) => [w, Math.log(1 + docs.length / (1 + docs.filter((d) => d.fields.some((f) => has(f.words, w))).length))]),
  );
  return docs
    .map((d) => {
      let score = 0;
      let found = 0;
      for (const w of wanted) {
        const best = Math.max(0, ...d.fields.filter((f) => has(f.words, w)).map((f) => f.weight));
        if (best) found++;
        score += best * rarity.get(w)!;
      }
      return { ...d, score: score * (found / wanted.length), found };
    })
    // A long pasted error shares a few common words with everything, so ask for a fair share of it.
    .filter((d) => d.found >= Math.max(1, Math.ceil(wanted.length * 0.3)))
    .sort((a, b) => b.score - a.score)
    .map((d) => ({ ...d.record, matched: matchedLines(d.record.failure, wanted) }));
}

export function matchedLines(failure: string | null, wanted: string[], max = 2): string[] {
  if (!failure) return [];
  return failure
    .split("\n")
    .map((line, i) => ({ line: line.trim(), i, n: tokens(line).filter((t) => wanted.includes(t)).length }))
    .filter((l) => l.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, max)
    .sort((a, b) => a.i - b.i)
    .map((l) => l.line);
}

const same = (a: string | null | undefined, b: string) => a?.toLowerCase() === b.toLowerCase();
const ref = (r: RecordSummary, at = r.createdAt): Ref => ({ id: r.id, title: r.title, repoName: r.repoName, status: r.status, at });

/** A solved record that began as somebody's question. */
const isAnswered = (r: RecordSummary) => r.source?.kind === "ask";
/** On an open record the asker is its contributor. Once answered, they move to `askedBy`. */
const asker = (r: RecordSummary) => (r.status === "open" ? r.contributor?.handle : r.askedBy?.handle);

export function profile(handle: string): Profile | null {
  const all = entries();
  const people = all.flatMap((e) => [e.record.contributor, e.record.askedBy]).filter((p) => p !== null);
  const known = people.find((p) => same(p.handle, handle));
  const answers = all.flatMap((e) => e.answers).filter((a) => same(a.handle, handle));
  if (!known && !answers.length) return null;
  const verified = all.map((e) => e.record).filter((r) => r.status === "verified" && same(r.contributor?.handle, handle));
  return {
    handle: known?.handle ?? answers[0]!.handle,
    machine: known?.kind === "machine",
    url: known?.url ?? null,
    contributions: verified.filter((r) => !isAnswered(r)).map((r) => ref(r)),
    solves: verified.filter(isAnswered).map((r) => ref(r, r.proof?.ranAt ?? r.createdAt)),
    asks: all.filter((e) => same(asker(e.record), handle)).map((e) => ref(e.record)),
    attempts: {
      total: answers.length,
      verified: answers.filter((a) => a.status === "verified").length,
      rejected: answers.filter((a) => a.status === "rejected").length,
    },
  };
}

/** "Claude Code" and "claude-code" are one harness. */
const harnessKey = (name: string) => name.toLowerCase().replace(/[\s_-]+/g, "-");

export function scoreboard(): Scoreboard {
  const all = entries();
  const judged = all.flatMap((e) => e.answers).filter((a) => a.status === "verified" || a.status === "rejected");
  const board = (nameOf: (a: Answer) => string | null, keyOf = (name: string) => name.toLowerCase()) => {
    const rows = new Map<string, { name: string; solves: number; attempts: number; lastSolvedAt: string | null }>();
    for (const a of judged) {
      const name = nameOf(a);
      if (!name) continue;
      const row = rows.get(keyOf(name)) ?? { name, solves: 0, attempts: 0, lastSolvedAt: null };
      row.attempts++;
      if (a.status === "verified") {
        row.solves++;
        if ((a.finishedAt ?? "") > (row.lastSolvedAt ?? "")) row.lastSolvedAt = a.finishedAt;
      }
      rows.set(keyOf(name), row);
    }
    const sorted = [...rows.values()].sort((a, b) => b.solves - a.solves || a.attempts - b.attempts || a.name.localeCompare(b.name));
    let rank = 0;
    return sorted.map((r, i) => {
      const prev = sorted[i - 1];
      if (!prev || prev.solves !== r.solves || prev.attempts !== r.attempts) rank = i + 1;
      return { rank, ...r };
    });
  };
  const shared = new Map<string, { name: string; records: number; machine: boolean }>();
  for (const { record } of all) {
    if (record.status !== "verified" || !record.contributor || isAnswered(record)) continue;
    const key = record.contributor.handle.toLowerCase();
    const row = shared.get(key) ?? { name: record.contributor.handle, records: 0, machine: record.contributor.kind === "machine" };
    row.records++;
    shared.set(key, row);
  }
  return {
    solvers: board((a) => a.handle),
    harnesses: board((a) => a.harness, harnessKey),
    models: board((a) => a.model),
    agents: board((a) => (a.harness && a.model ? `${a.harness}, ${a.model}` : null), harnessKey),
    contributors: [...shared.values()].sort((a, b) => b.records - a.records || a.name.localeCompare(b.name)),
    openRecords: all.filter((e) => e.record.status === "open").length,
  };
}

export function feed(): Feed {
  const verified = list({ status: "verified" });
  return { fresh: verified.filter((r) => r.inWindow), free: verified.filter((r) => !r.inWindow) };
}
