import { createHash, randomBytes } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { type Answer, RECORD_ID, RecordJson, repoSlug } from "./record.ts";

export interface StoredRecord {
  record: RecordJson;
  instruction: string;
  answers: Answer[];
}

export interface NewRecord {
  title: string;
  repo: string;
  commit: string;
  check: string;
  language: string;
  runtime: string | null;
  error: string | null;
  details: string | null;
  handle: string;
}

const MAX_FILE = 2_000_000;

/** Records are plain folders. This reads them, and writes only open records and their answers. */
export class Store {
  readonly dir: string;
  /** Folders that could not be read as records, with the reason. Shown by /health. */
  problems: { id: string; reason: string }[] = [];
  #records = new Map<string, StoredRecord>();
  #signature = "";
  #checkedAt = 0;
  #version = 0;

  constructor(dir: string) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
    this.refresh(true);
  }

  /** Grows each time the folder's content changes, so an index knows when to rebuild. */
  get version(): number {
    return this.#version;
  }

  /** Pick up records that arrived through Git. Cheap: stats files, at most once a second. */
  refresh(force = false): void {
    if (!force && Date.now() - this.#checkedAt < 1000) return;
    this.#checkedAt = Date.now();
    const ids = readdirSync(this.dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && RECORD_ID.test(e.name))
      .map((e) => e.name)
      .sort();
    const signature = ids.map((id) => `${id}:${stamp(join(this.dir, id, "record.json"))}:${stamp(join(this.dir, id, "instruction.md"))}:${stamp(join(this.dir, id, "answers"))}`).join("|");
    if (signature === this.#signature) return;
    this.#signature = signature;

    const next = new Map<string, StoredRecord>();
    this.problems = [];
    for (const id of ids) {
      if (!existsSync(join(this.dir, id, "record.json"))) continue;
      try {
        next.set(id, this.#read(id));
      } catch (err) {
        this.problems.push({ id, reason: err instanceof Error ? err.message : String(err) });
      }
    }
    this.#records = next;
    this.#version++;
  }

  #read(id: string): StoredRecord {
    const root = join(this.dir, id);
    const parsed = RecordJson.safeParse(JSON.parse(readFileSync(join(root, "record.json"), "utf8")));
    if (!parsed.success) {
      throw new Error(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    }
    if (parsed.data.id !== id) throw new Error(`record.json says its id is ${parsed.data.id}`);
    const answersDir = join(root, "answers");
    const answers = existsSync(answersDir)
      ? readdirSync(answersDir)
          .filter((f) => f.endsWith(".json"))
          .map((f) => JSON.parse(readFileSync(join(answersDir, f), "utf8")) as Answer)
          .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at))
      : [];
    const instruction = join(root, "instruction.md");
    return { record: parsed.data, instruction: existsSync(instruction) ? readFileSync(instruction, "utf8") : "", answers };
  }

  all(): StoredRecord[] {
    this.refresh();
    return [...this.#records.values()].sort((a, b) => b.record.created_at.localeCompare(a.record.created_at) || a.record.id.localeCompare(b.record.id));
  }

  get(id: string): StoredRecord | undefined {
    this.refresh();
    return this.#records.get(id);
  }

  path(id: string): string {
    if (!RECORD_ID.test(id)) throw new Error("bad record id");
    return join(this.dir, id);
  }

  /** Every file in a record's folder, by relative path. Answers are registry bookkeeping, not part of the task. */
  files(id: string, keep: (path: string) => boolean = () => true): Record<string, string> {
    const root = this.path(id);
    const out: Record<string, string> = {};
    const walk = (dir: string) => {
      for (const name of readdirSync(dir).sort()) {
        const full = join(dir, name);
        const rel = relative(root, full).split(sep).join("/");
        const info = lstatSync(full);
        if (rel === "answers" || name === ".DS_Store" || info.isSymbolicLink()) continue;
        if (info.isDirectory()) walk(full);
        else if (keep(rel) && info.size <= MAX_FILE) out[rel] = readFileSync(full, "utf8");
      }
    };
    walk(root);
    return out;
  }

  /** The recorded change: every patch under solution/. */
  change(id: string): string | null {
    if (!existsSync(join(this.path(id), "solution"))) return null;
    const patches = Object.values(this.files(id, (p) => /^solution\/.+\.(?:patch|diff)$/.test(p)));
    return patches.length ? patches.join("\n") : null;
  }

  /** The same question asked twice gets the same id, so it lands on one record. */
  static idFor(r: Pick<NewRecord, "title" | "repo" | "commit" | "check">): string {
    const slug = r.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
    const hash = createHash("sha256").update([repoSlug(r.repo).toLowerCase(), r.commit.toLowerCase(), r.check].join("\0")).digest("hex").slice(0, 8);
    return `${slug || "record"}-${hash}`;
  }

  createOpen(input: NewRecord, now = new Date()): { stored: StoredRecord; created: boolean } {
    this.refresh(true);
    const id = Store.idFor(input);
    const suffix = id.slice(-9);
    const same = [...this.#records.values()].find((s) => s.record.status === "open" && s.record.id.endsWith(suffix));
    if (same) return { stored: same, created: false };

    const { details, handle, ...facts } = input;
    const record = {
      id,
      ...facts,
      status: "open",
      asked_by: handle,
      contributor: null,
      difficulty: null,
      proof: null,
      licence: null,
      created_at: now.toISOString(),
      window_until: null,
    };
    const root = this.path(id);
    mkdirSync(root, { recursive: true });
    writeAtomic(join(root, "instruction.md"), instructionFor(input));
    writeAtomic(join(root, "record.json"), json(record));
    this.refresh(true);
    const stored = this.#records.get(id);
    if (!stored) throw new Error("the record was written but could not be read back");
    return { stored, created: true };
  }

  newAnswerId(): string {
    return randomBytes(6).toString("hex");
  }

  saveAnswer(answer: Answer, patch?: string): void {
    const dir = join(this.path(answer.record_id), "answers");
    mkdirSync(dir, { recursive: true });
    if (patch !== undefined) writeAtomic(join(dir, `${answer.id}.patch`), patch);
    writeAtomic(join(dir, `${answer.id}.json`), json(answer));
    this.refresh(true);
  }

  answerPatch(recordId: string, answerId: string): string {
    if (!/^[a-f0-9]{12}$/.test(answerId)) throw new Error("bad answer id");
    return readFileSync(join(this.path(recordId), "answers", `${answerId}.patch`), "utf8");
  }

  /** Close an open record with the change that passed. */
  close(id: string, patch: string, fields: Partial<RecordJson>): StoredRecord {
    const root = this.path(id);
    const raw = JSON.parse(readFileSync(join(root, "record.json"), "utf8"));
    mkdirSync(join(root, "solution"), { recursive: true });
    writeAtomic(join(root, "solution", "change.patch"), patch);
    writeAtomic(join(root, "record.json"), json({ ...raw, ...fields, status: "verified" }));
    this.refresh(true);
    return this.#records.get(id)!;
  }
}

function instructionFor(r: NewRecord): string {
  const fence = "`".repeat(Math.max(3, ...[...(r.error ?? "").matchAll(/`+/g)].map((m) => m[0].length + 1)));
  return [
    `# ${r.title}`,
    `Repository: ${r.repo} at \`${r.commit}\``,
    r.details,
    `This command fails. Change the code so that it passes, without removing or skipping any test.`,
    `    ${r.check}`,
    r.error ? `What it prints:\n\n${fence}\n${r.error}\n${fence}` : null,
  ]
    .filter(Boolean)
    .join("\n\n")
    .concat("\n");
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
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
