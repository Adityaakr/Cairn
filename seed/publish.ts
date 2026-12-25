// Runs captures through the engine and writes the ones that hold to records/.
// A rejection is published only when it says something about the change itself. An install that
// failed or a check that could not start says something about this machine, so it is only logged.
// Usage: node publish.ts <log.jsonl> [jobs] [capture id...]
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const [log, jobs = "3", ...ids] = process.argv.slice(2);
if (!log) throw new Error("usage: publish.ts <log.jsonl> [jobs] [capture id...]");
const root = dirname(import.meta.dirname);
const engine = join(root, "packages/engine/bin/engine.js");
const captures = join(import.meta.dirname, "captures");
const records = join(root, "records");
const TELLING = new Set(["old_passes", "test_file_removed", "test_case_removed", "test_list_shrunk", "test_skipped", "no_tests_ran", "no_code_change"]);

interface Verdict { status: string; rejection: { code: string; message: string } | null; path: string | null }

function verify(id: string, out: string): Promise<Verdict> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [engine, "verify", join(captures, id), "--publish", out, "--allow-rejected", "--json", "--quiet"], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("close", () => {
      try {
        resolve(JSON.parse(stdout));
      } catch {
        reject(new Error(stderr.slice(-500) || "the engine printed nothing"));
      }
    });
  });
}

const done = new Set(existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line).id) : []);
const queue = (ids.length ? ids : readdirSync(captures)).filter((id) => ids.length > 0 || !done.has(id));
await Promise.all(Array.from({ length: Number(jobs) }, async () => {
  for (let id = queue.shift(); id; id = queue.shift()) {
    const stage = mkdtempSync(join(dirname(log), "stage-"));
    let line: Record<string, unknown>;
    try {
      const { status, rejection, path } = await verify(id, stage);
      const keep = path && (status !== "rejected" || TELLING.has(rejection!.code));
      if (keep) {
        const target = join(records, basename(path));
        rmSync(target, { recursive: true, force: true });
        renameSync(path, target);
      }
      line = { id, status, code: rejection?.code ?? null, message: rejection?.message ?? null, record: keep ? basename(path) : null };
    } catch (error) {
      line = { id, status: "error", code: null, message: String(error), record: null };
    }
    rmSync(stage, { recursive: true, force: true });
    appendFileSync(log, JSON.stringify(line) + "\n");
    console.log(String(line.status).padEnd(9), id, line.code ?? "", line.message ?? "");
  }
}));
