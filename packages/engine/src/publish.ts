import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { isSafeRelativePath, parseRecord, validateRecordDir } from "@cairn/format";
import type { FileMap, VerifyResult } from "./engine.js";
import { EngineError } from "./errors.js";

export interface PublishOptions {
  /** Also write rejected records. Off by default, so a commons only holds what holds up. */
  allowRejected?: boolean;
  /** Where the hidden test goes, for the buyer feed. It is never written next to the public record. */
  hiddenDir?: string;
}

async function writeAll(dir: string, files: FileMap): Promise<void> {
  for (const [path, content] of files) {
    if (!isSafeRelativePath(path)) throw new EngineError(`Unsafe path in a record: ${path}`);
    const target = join(dir, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
    if (path.endsWith(".sh")) await chmod(target, 0o755);
  }
}

/**
 * Writes records/<id>/ and returns its path. The folder is checked first and then moved into place,
 * so nobody reads half a record. A verified record can replace the open one it answers, and a rerun can replace itself.
 */
export async function publish(result: VerifyResult, recordsDir: string, options: PublishOptions = {}): Promise<string> {
  const { record } = result;
  if (!record || result.files.size === 0) throw new EngineError(`There is no record to publish: ${result.rejection?.message ?? "unknown reason"}`);
  if (record.status === "rejected" && !options.allowRejected) throw new EngineError(`Rejected records are not published: ${record.rejection!.message}`);
  if (result.hidden.size > 0 && !options.hiddenDir) throw new EngineError("This record has a hidden test. Say where to keep it with hiddenDir, outside the public records.");

  const root = resolve(recordsDir);
  await mkdir(root, { recursive: true });
  const target = join(root, record.id);
  if (existsSync(target)) await mustReplace(target, record.status);

  const staging = await mkdtemp(join(root, ".staging-"));
  try {
    const folder = join(staging, record.id);
    await writeAll(folder, result.files);
    const check = await validateRecordDir(folder);
    if (!check.ok) throw new EngineError(`The record did not pass its own check:\n${check.errors.join("\n")}`);
    if (options.hiddenDir && result.hidden.size > 0) {
      const hidden = resolve(options.hiddenDir);
      if (`${hidden}/`.startsWith(`${root}/`)) throw new EngineError("The hidden test must not sit inside the public records.");
      await writeAll(join(hidden, record.id), result.hidden);
    }
    if (existsSync(target)) await rename(target, join(staging, "previous"));
    await rename(folder, target);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return target;
}

async function mustReplace(target: string, status: string): Promise<void> {
  const parsed = parseRecord(JSON.parse(await readFile(join(target, "record.json"), "utf8")));
  const current = parsed.ok ? parsed.value.status : "unknown";
  if (current === "verified" && status !== "verified") throw new EngineError(`${target} is already verified, and a ${status} record cannot replace it.`);
}
