import { lstat, readFile, readdir } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";
import { z } from "zod";
import { parseTaskToml } from "./harbor.js";
import { captureSchema, isSafeRelativePath, recordSchema, type Capture, type CairnRecord } from "./schema.js";
import { scanSecrets } from "./secrets.js";

export type ParseResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

function parseWith<T>(schema: z.ZodType<T>, input: unknown): ParseResult<T> {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, value: result.data };
  return { ok: false, errors: result.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`) };
}

export const parseRecord = (input: unknown): ParseResult<CairnRecord> => parseWith(recordSchema, input);
export const parseCapture = (input: unknown): ParseResult<Capture> => parseWith(captureSchema, input);

export interface ValidationResult {
  ok: boolean;
  record: CairnRecord | null;
  errors: string[];
}

/** Every file a patch touches, with both names of a rename. */
export function patchPaths(patch: string): string[] {
  const paths = new Set<string>();
  const add = (raw: string, strip: boolean) => {
    let path = raw.replace(/\t.*$/, "");
    if (path.startsWith('"') && path.endsWith('"')) path = unquoteGitPath(path);
    if (path === "/dev/null") return;
    paths.add(strip ? path.replace(/^[ab]\//, "") : path);
  };
  let hunkOld = 0;
  let hunkNew = 0;
  for (const line of patch.split("\n")) {
    if (hunkOld > 0 || hunkNew > 0) {
      // Inside a hunk, "--- x" is a removed line, not a header.
      if (line.startsWith("-")) hunkOld--;
      else if (line.startsWith("+")) hunkNew--;
      else if (!line.startsWith("\\")) {
        hunkOld--;
        hunkNew--;
      }
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      hunkOld = Number(hunk[1] ?? 1);
      hunkNew = Number(hunk[2] ?? 1);
      continue;
    }
    const header = /^diff --git (?:"?a\/)(.+?)"? "?b\/(.+?)"?$/.exec(line);
    if (header && header[1] === header[2]) add(`${line.includes('"') ? `"${header[1]}"` : header[1]}`, false);
    const named = /^(?:---|\+\+\+) (.+)$/.exec(line);
    if (named) add(named[1]!, true);
    const moved = /^(?:rename|copy) (?:from|to) (.+)$/.exec(line);
    if (moved) add(moved[1]!, false);
  }
  return [...paths].sort();
}

function unquoteGitPath(quoted: string): string {
  const bytes: number[] = [];
  const body = quoted.slice(1, -1);
  const simple: Record<string, string> = { n: "\n", t: "\t", r: "\r", '"': '"', "\\": "\\", a: "\x07", b: "\b", f: "\f", v: "\v" };
  for (let i = 0; i < body.length; i++) {
    if (body[i] !== "\\") {
      bytes.push(...Buffer.from(body[i]!));
      continue;
    }
    const octal = /^[0-7]{3}/.exec(body.slice(i + 1));
    if (octal) {
      bytes.push(Number.parseInt(octal[0], 8));
      i += 3;
    } else {
      bytes.push(...Buffer.from(simple[body[i + 1]!] ?? body[i + 1]!));
      i++;
    }
  }
  return Buffer.from(bytes).toString("utf8");
}

async function readText(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function listFiles(root: string, errors: string[]): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    if (entry.isSymbolicLink()) errors.push(`${relative(root, path)}: links are not allowed in a record`);
    else if (entry.isFile()) files.push(relative(root, path));
  }
  return files.sort();
}

/** Checks a records/<id>/ folder: the schema, the Harbor files, and that they agree with each other. */
export async function validateRecordDir(directory: string): Promise<ValidationResult> {
  const dir = resolve(directory);
  const errors: string[] = [];
  const stat = await lstat(dir).catch(() => null);
  if (!stat?.isDirectory()) return { ok: false, record: null, errors: [`${directory}: not a folder`] };

  const json = await readText(join(dir, "record.json"));
  if (json === null) return { ok: false, record: null, errors: ["record.json: missing"] };
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, record: null, errors: ["record.json: not valid JSON"] };
  }
  const parsed = parseRecord(raw);
  if (!parsed.ok) return { ok: false, record: null, errors: parsed.errors.map((error) => `record.json: ${error}`) };
  const record = parsed.value;

  if (basename(dir) !== record.id) errors.push(`folder name must be ${record.id}`);
  const files = await listFiles(dir, errors);
  const has = (path: string) => files.includes(path);

  for (const path of ["task.toml", "instruction.md", "environment/Dockerfile", "environment/before.patch", "tests/test.sh"]) {
    if (!has(path)) errors.push(`${path}: missing`);
  }
  if (has("instruction.md") && !(await readText(join(dir, "instruction.md")))?.trim()) errors.push("instruction.md: empty");

  const toml = await readText(join(dir, "task.toml"));
  if (toml !== null) {
    try {
      const task = parseTaskToml(toml);
      if (task.metadata.cairn.id !== record.id) errors.push("task.toml: id differs from record.json");
      if (task.metadata.cairn.commit !== record.repo.commit) errors.push("task.toml: commit differs from record.json");
    } catch (error) {
      errors.push(`task.toml: ${error instanceof z.ZodError ? z.prettifyError(error) : (error as Error).message}`);
    }
  }

  const held = files.filter((path) => path.startsWith("tests/files/")).map((path) => path.slice("tests/files/".length));
  const declared = [...record.check.held_files].sort();
  if (held.join("\n") !== declared.join("\n")) errors.push("tests/files: differs from check.held_files in record.json");

  const before = await readText(join(dir, "environment/before.patch"));
  if (before) checkPatch("environment/before.patch", before, errors);
  const change = await readText(join(dir, "solution/change.patch"));
  if (record.status === "open") {
    if (files.some((path) => path.startsWith("solution/"))) errors.push("solution/: an open record has no solution");
  } else if (record.change) {
    if (change === null) errors.push("solution/change.patch: missing");
    if (!has("solution/solve.sh")) errors.push("solution/solve.sh: missing");
  }
  if (change !== null) {
    const paths = checkPatch("solution/change.patch", change, errors);
    if (record.change && paths.join("\n") !== [...record.change.paths].sort().join("\n")) {
      errors.push("solution/change.patch: files differ from change.paths in record.json");
    }
    for (const path of paths) {
      if (declared.includes(path)) errors.push(`solution/change.patch: ${path} is a held test file`);
    }
  }

  for (const run of record.proof?.runs ?? []) {
    if (run.log && !has(run.log)) errors.push(`${run.log}: missing`);
  }
  for (const path of files) {
    for (const finding of scanSecrets((await readText(join(dir, path))) ?? "")) {
      errors.push(`${path}:${finding.line}: looks like a ${finding.rule} (${finding.preview})`);
    }
  }
  return { ok: errors.length === 0, record, errors };
}

function checkPatch(name: string, patch: string, errors: string[]): string[] {
  const paths = patchPaths(patch);
  for (const path of paths) {
    if (!isSafeRelativePath(path)) errors.push(`${name}: ${JSON.stringify(path)} leaves the repo`);
  }
  if (patch.trim() !== "" && paths.length === 0) errors.push(`${name}: not a git patch`);
  return paths;
}
