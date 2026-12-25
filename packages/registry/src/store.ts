import { randomBytes } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { type CairnRecord, isSafeRelativePath, parseRecord } from "@cairn/format";
import type { Answer } from "./record.ts";

export interface StoredRecord {
  record: CairnRecord;
  instruction: string;
  /** Every answer sent to this record, oldest first, whatever became of it. */
  answers: Answer[];
}

const MAX_FILE = 2_000_000;
const ANSWER_ID = /^[a-f0-9]{12}$/;

/**
 * Records and answers are plain files, so Git holds the whole registry:
 *
 *   records/<id>/                    one Harbor task, written by the engine
 *   answers/<record id>/<n>.json and <n>.patch
 *
 * Answers sit beside the records and not inside them, because a record folder is
 * what a buyer runs, and because solving a question replaces its folder.
 *
 * Hidden tests live in a third folder that must stay out of the public repo:
 * whatever hiddenDir/<id>/ holds is laid over the record's own files.
 */
export class Store {
  readonly dir: string;
  readonly answersDir: string;
  readonly hiddenDir: string | null;
  /** Folders that could not be read as records, with the reason. Shown by /health. */
  problems: { id: string; reason: string }[] = [];
  #records = new Map<string, StoredRecord>();
  #signature = "";
  #checkedAt = 0;
  #version = 0;

  constructor(dir: string, options: { answersDir?: string; hiddenDir?: string | null } = {}) {
    this.dir = resolve(dir);
    this.answersDir = resolve(options.answersDir ?? join(dir, "..", "answers"));
    this.hiddenDir = options.hiddenDir ? resolve(options.hiddenDir) : null;
    mkdirSync(this.dir, { recursive: true });
    this.refresh(true);
  }

  /** Grows each time the files change, so an index knows when to rebuild. */
  get version(): number {
    return this.#version;
  }

  /** Pick up records that arrived through Git. Cheap: stats files, at most once a second. */
  refresh(force = false): void {
    if (!force && Date.now() - this.#checkedAt < 1000) return;
    this.#checkedAt = Date.now();
    const ids = folders(this.dir);
    const asked = folders(this.answersDir);
    const signature = [
      ...ids.map((id) => `${id}:${stamp(join(this.dir, id, "record.json"))}:${stamp(join(this.dir, id, "instruction.md"))}`),
      ...asked.map((id) => `${id}:${stamp(join(this.answersDir, id))}`),
    ].join("|");
    if (signature === this.#signature) return;
    this.#signature = signature;

    this.problems = [];
    const attempt = <T>(id: string, read: () => T): T | undefined => {
      try {
        return read();
      } catch (err) {
        this.problems.push({ id, reason: err instanceof Error ? err.message : String(err) });
        return undefined;
      }
    };

    const next = new Map<string, StoredRecord>();
    for (const id of ids) {
      const stored = attempt(id, () => this.#readRecord(id));
      if (stored) next.set(id, { ...stored, answers: asked.includes(id) ? (attempt(`answers/${id}`, () => this.#readAnswers(id)) ?? []) : [] });
    }
    this.#records = next;
    this.#version++;
  }

  #readRecord(id: string): Omit<StoredRecord, "answers"> {
    const root = join(this.dir, id);
    if (!existsSync(join(root, "record.json"))) throw new Error("record.json is missing");
    const parsed = parseRecord(JSON.parse(readFileSync(join(root, "record.json"), "utf8")));
    if (!parsed.ok) throw new Error(parsed.errors.join("; "));
    if (parsed.value.id !== id) throw new Error(`record.json says its id is ${parsed.value.id}`);
    const instruction = join(root, "instruction.md");
    return { record: parsed.value, instruction: existsSync(instruction) ? readFileSync(instruction, "utf8") : "" };
  }

  #readAnswers(id: string): Answer[] {
    return readdirSync(join(this.answersDir, id))
      .filter((f) => f.endsWith(".json"))
      // Answers saved before the harness was asked for do not have the field.
      .map((f) => ({ harness: null, ...(JSON.parse(readFileSync(join(this.answersDir, id, f), "utf8")) as Omit<Answer, "harness">) }) as Answer)
      .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at) || a.id.localeCompare(b.id));
  }

  /** Newest first. */
  all(): StoredRecord[] {
    this.refresh();
    return [...this.#records.values()].sort(
      (a, b) => Date.parse(b.record.created_at) - Date.parse(a.record.created_at) || a.record.id.localeCompare(b.record.id),
    );
  }

  get(id: string): StoredRecord | undefined {
    this.refresh();
    return this.#records.get(id);
  }

  path(id: string): string {
    if (!isSafeRelativePath(id) || id.includes("/")) throw new Error("bad record id");
    return join(this.dir, id);
  }

  /** Every file of a record's task, by relative path, with its hidden test if this registry holds one. */
  files(id: string): Record<string, string> {
    const open = readTree(this.path(id));
    if (!this.hiddenDir || !existsSync(join(this.hiddenDir, id))) return open;
    return { ...readTree(join(this.hiddenDir, id)), ...open };
  }

  change(id: string): string | null {
    const path = join(this.path(id), "solution", "change.patch");
    return existsSync(path) ? readFileSync(path, "utf8") : null;
  }

  /** Move a folder the engine built into records/. Readers see the old folder or the new one, never half of either. */
  install(builtDir: string, id: string): StoredRecord {
    const target = this.path(id);
    const staging = join(this.dir, `.incoming-${randomBytes(4).toString("hex")}`);
    try {
      cpSync(builtDir, join(staging, "next"), { recursive: true });
      if (existsSync(target)) renameSync(target, join(staging, "previous"));
      renameSync(join(staging, "next"), target);
    } finally {
      rmSync(staging, { recursive: true, force: true });
    }
    this.refresh(true);
    const stored = this.#records.get(id);
    if (!stored) throw new Error(this.problems.find((p) => p.id === id)?.reason ?? `record ${id} could not be read back`);
    return stored;
  }

  static newAnswerId(): string {
    return randomBytes(6).toString("hex");
  }

  saveAnswer(answer: Answer, patch?: string): void {
    const dir = join(this.answersDir, answer.record_id);
    mkdirSync(dir, { recursive: true });
    if (patch !== undefined) writeAtomic(join(dir, `${answer.id}.patch`), patch);
    writeAtomic(join(dir, `${answer.id}.json`), `${JSON.stringify(answer, null, 2)}\n`);
    this.refresh(true);
  }

  answerPatch(answer: Answer): string {
    if (!ANSWER_ID.test(answer.id)) throw new Error("bad answer id");
    return readFileSync(join(this.answersDir, answer.record_id, `${answer.id}.patch`), "utf8");
  }
}

function readTree(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const full = join(dir, name);
      const info = lstatSync(full);
      if (name === ".DS_Store" || info.isSymbolicLink()) continue;
      if (info.isDirectory()) walk(full);
      else if (info.size <= MAX_FILE) out[relative(root, full).split(sep).join("/")] = readFileSync(full, "utf8");
    }
  };
  walk(root);
  return out;
}

function folders(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith("."))
    .map((e) => e.name)
    .sort();
}

function stamp(path: string): string {
  try {
    const s = statSync(path);
    return `${s.mtimeMs}-${s.size}`;
  } catch {
    return "none";
  }
}

function writeAtomic(path: string, content: string): void {
  const tmp = `${path}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    writeFileSync(tmp, content);
    renameSync(tmp, path);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
}
