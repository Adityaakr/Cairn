import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  parseCapture,
  patchPaths,
  validateRecordDir,
  type Capture,
  type CairnRecord,
  type Contributor,
  type Difficulty,
} from "@cairn/format";
import { measureDifficulty } from "./difficulty.js";
import { EngineError, Rejected } from "./errors.js";
import type { Repo } from "./repo.js";
import type { GeneratedLock } from "./toolchain.js";

/** An answer to an open record: a patch on the state the question left the code in. */
export interface Answer {
  patch: string;
  contributor: Contributor;
  /** What the solver worked in. Null when they did not say. */
  harness?: string | null;
  difficulty?: Difficulty | null;
}

/** What the engine works from, whether it came from a capture, a record or an answer. */
export interface Source {
  /** Set when the result keeps an id that already exists. */
  id: string | null;
  title: string;
  problem: string | null;
  repo: Capture["repo"];
  licence: string | null;
  wanted: Capture["environment"];
  check: { command: string; kind: CairnRecord["check"]["kind"] | null; timeout_sec: number };
  difficulty: Difficulty | null;
  contributor: Contributor;
  asked_by: Contributor | null;
  source: CairnRecord["source"];
  tags: string[];
  created_at: string;
  window: boolean;
  window_until: string | null | undefined;
  hardening: CairnRecord["hardening"];
  locks: { old: GeneratedLock | null; fresh: GeneratedLock | null };
  /** Builds the two states. `fresh` is null when nobody has solved it yet. */
  load(repo: Repo): Promise<{ original: string; fresh: string | null }>;
}

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new EngineError(`${path}: ${(error as Error).message}`);
  }
}

/** Opens a folder that holds a capture.json or a record.json. */
export async function openSource(dir: string): Promise<Source> {
  if (existsSync(join(dir, "capture.json"))) return captureSource(dir);
  if (existsSync(join(dir, "record.json"))) return recordSource(dir);
  throw new EngineError(`${dir} has no capture.json or record.json`);
}

async function captureSource(dir: string): Promise<Source> {
  const parsed = parseCapture(await readJson(join(dir, "capture.json")));
  if (!parsed.ok) throw new EngineError(`capture.json is not valid:\n${parsed.errors.join("\n")}`);
  const capture = parsed.value;
  return {
    id: null,
    title: capture.title,
    problem: capture.problem,
    repo: capture.repo,
    licence: capture.licence,
    wanted: capture.environment,
    check: capture.check,
    difficulty: measureDifficulty(capture.session),
    contributor: capture.contributor,
    asked_by: null,
    source: { ...capture.source, harness: capture.source.harness ?? capture.session?.harness ?? null },
    tags: capture.tags,
    created_at: capture.created_at,
    window: capture.window,
    window_until: undefined,
    hardening: null,
    locks: { old: null, fresh: null },
    async load(repo) {
      const base = await repo.baseTree();
      return {
        original: await repo.readState(base, dir, capture.before, "before"),
        fresh: capture.after ? await repo.readState(base, dir, capture.after, "after") : null,
      };
    },
  };
}

async function readRecord(dir: string): Promise<CairnRecord> {
  const { record, errors } = await validateRecordDir(dir);
  // The folder may be a copy under another name. Everything else has to hold.
  const real = errors.filter((error) => !error.startsWith("folder name must be"));
  if (!record || real.length > 0) throw new EngineError(`${dir} is not a valid record:\n${real.join("\n")}`);
  return record;
}

async function readLock(record: CairnRecord, folder: string): Promise<GeneratedLock | null> {
  const name = record.environment.language === "python" ? "requirements.lock" : "package-lock.json";
  const path = join(folder, name);
  return existsSync(path) ? { name, content: await readFile(path, "utf8") } : null;
}

async function recordSource(dir: string): Promise<Source> {
  const record = await readRecord(dir);
  const { lockfile: _, ...environment } = record.environment;
  const old = await readLock(record, join(dir, "environment"));
  return {
    id: record.id,
    title: record.title,
    problem: await savedProblem(dir),
    repo: record.repo,
    licence: record.licence,
    wanted: environment,
    check: record.check,
    difficulty: record.difficulty,
    contributor: record.contributor,
    asked_by: record.asked_by,
    source: record.source,
    tags: record.tags,
    created_at: record.created_at,
    window: record.window_until !== null,
    window_until: record.window_until,
    hardening: record.hardening,
    locks: { old, fresh: (await readLock(record, join(dir, "solution"))) ?? old },
    async load(repo) {
      const before = await repo.applyPatch(await repo.baseTree(), await readFile(join(dir, "environment/before.patch")), "before patch");
      const held = new Map<string, { content: Buffer; executable: boolean } | null>();
      const entries = await repo.entries(before);
      for (const path of record.check.held_files) {
        held.set(path, { content: await readFile(join(dir, "tests/files", path)), executable: entries.get(path)?.mode === "100755" });
      }
      for (const path of record.check.removed_files) held.set(path, null);
      const old = await repo.writeFiles(before, held);
      if (!record.change) return { original: before, fresh: null };
      return { original: before, fresh: await repo.applyPatch(old, await readFile(join(dir, "solution/change.patch")), "change") };
    },
  };
}

/** Puts an answer on an open record. The test that asks the question stays exactly as it was asked. */
export async function answerSource(dir: string, answer: Answer): Promise<Source> {
  const record = await readRecord(dir);
  if (record.status !== "open") throw new EngineError(`${record.id} is ${record.status}, not open`);
  const question = await recordSource(dir);
  const held = new Set([...record.check.held_files, ...record.check.removed_files]);
  return {
    ...question,
    difficulty: answer.difficulty ?? null,
    contributor: answer.contributor,
    asked_by: record.contributor,
    // The asker's harness did not make this fix, so it never carries over.
    source: { ...question.source, harness: answer.harness ?? null },
    async load(repo) {
      const touched = patchPaths(answer.patch).filter((path) => held.has(path));
      if (touched.length > 0) throw new Rejected("question_changed", "The answer edits the test that asks the question.", touched);
      const { original } = await question.load(repo);
      return { original, fresh: await repo.applyPatch(original, answer.patch, "answer") };
    },
  };
}

/** The problem text sits between the title and the first fixed line of instruction.md. */
async function savedProblem(dir: string): Promise<string | null> {
  const text = await readFile(join(dir, "instruction.md"), "utf8");
  const match = /^# .*\n\n([\s\S]*?)\n\nThe repo is in `\/app`\./.exec(text);
  return match?.[1]?.trim() || null;
}
