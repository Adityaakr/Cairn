import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  type CairnRecord,
  type CaptureInput,
  recordId,
  recordSchema,
  renderDockerfile,
  renderInstruction,
  renderSolveScript,
  renderTaskToml,
  renderTestScript,
  windowEnd,
} from "@cairn/format";
import { onTestFinished } from "vitest";
import type { Built, Engine } from "../src/desk.ts";

/** Everything here is made up for tests and stays in temporary folders. */
export const COMMIT = "0123456789abcdef0123456789abcdef01234567";
export const PATCH = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -1 +1 @@
-export const a = 1;
+export const a = 2;
`;
export const WRONG = PATCH.replace("a = 2", "a = 3");

/** Concurrent tests pass their own `onTestFinished`, because the global one cannot tell them apart. */
export function tempDir(cleanUp: (fn: () => void) => void = onTestFinished): string {
  const dir = mkdtempSync(join(tmpdir(), "cairn-registry-test-"));
  cleanUp(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, "records");
}

export const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

const run = (side: "old" | "new", attempt: number) => ({
  side,
  attempt,
  exit_code: side === "old" ? 1 : 0,
  duration_ms: 900,
  tests: { total: 3, passed: side === "old" ? 2 : 3, failed: side === "old" ? 1 : 0, skipped: 0 },
  log: `proof/${side}-${attempt}.log`,
});

export function makeRecord(over: Record<string, unknown> & { id: string }): CairnRecord {
  const status = over.status ?? "verified";
  const created = (over.created_at as string) ?? daysAgo(1);
  return recordSchema.parse({
    format: "cairn.record/1",
    title: "Example problem",
    status,
    rejection: status === "rejected" ? { code: "test_file_removed", message: "Three test files disappeared between the two runs." } : null,
    repo: { url: "https://github.com/example/project", commit: COMMIT },
    licence: "MIT",
    environment: { language: "typescript", runtime: { name: "node", version: "22" }, package_manager: "npm", lockfile: "package-lock.json" },
    check: { command: "npm test", kind: "test", held_files: ["test/a.test.ts"] },
    failure: "expected 1 to be 2",
    change: status === "open" ? null : { files: 1, additions: 1, deletions: 1, paths: ["src/a.ts"] },
    difficulty: null,
    proof: {
      ran_at: created,
      engine: "0.1.0",
      platform: "darwin-arm64",
      runtime: "node 22",
      isolation: { network: "denied", method: "sandbox-exec" },
      runs: status === "open" ? [run("old", 1), run("old", 2)] : [run("old", 1), run("old", 2), run("new", 1), run("new", 2)],
    },
    contributor: { handle: "ada" },
    source: { kind: "session" },
    created_at: created,
    window_until: status === "open" ? null : windowEnd(created),
    ...over,
  });
}

export function writeRecord(root: string, over: Record<string, unknown> & { id: string }, extra: Record<string, string> = {}, patch = PATCH): string {
  const record = makeRecord(over);
  const dir = join(root, record.id);
  const files: Record<string, string> = {
    "record.json": JSON.stringify(record, null, 2),
    "task.toml": renderTaskToml(record),
    "instruction.md": renderInstruction(record, null),
    "environment/Dockerfile": renderDockerfile(record),
    "environment/before.patch": "",
    "tests/test.sh": renderTestScript(record),
    "tests/files/test/a.test.ts": "test('a', () => {});\n",
    ...(record.status === "open" ? {} : { "solution/solve.sh": renderSolveScript(record), "solution/change.patch": patch }),
    ...extra,
  };
  for (const r of record.proof?.runs ?? []) files[r.log!] = "output\n";
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

/**
 * Stands in for the engine where a test is about what the registry does with a
 * verdict. A change passes when it sets a to 2. It proves nothing about the
 * engine: engine.test.ts runs the real one.
 */
export const scripted: Engine = {
  async ask({ capture, after, out }) {
    const { title, repo, check, contributor } = capture as CaptureInput;
    if (after !== null) {
      const id = recordId({ title, repo: repo.url, commit: repo.commit, command: check.command, change: after });
      const over = { id, title, repo, check: { command: check.command, kind: "test", held_files: ["test/a.test.ts"] }, contributor };
      if (!after.includes("a = 2")) return { record: makeRecord({ ...over, status: "rejected", rejection: { code: "new_fails", message: "The check still fails." } }), dir: null };
      return { record: makeRecord(over), dir: writeRecord(out, over, {}, after) };
    }
    const id = recordId({ title, repo: repo.url, commit: repo.commit, command: check.command, change: "" });
    if (check.command === "true") return { record: makeRecord({ id, status: "rejected", rejection: { code: "old_passes", message: "The check passes." } }), dir: null };
    const over = { id, title, status: "open", repo, check: { command: check.command, kind: "test", held_files: ["test/a.test.ts"] }, contributor, source: { kind: "ask" } };
    return { record: makeRecord(over), dir: writeRecord(out, over) };
  },
  async answer({ openDir, patch, solver, harness, out }): Promise<Built> {
    const open = JSON.parse(await import("node:fs/promises").then((fs) => fs.readFile(join(openDir, "record.json"), "utf8")));
    const base = { title: open.title, repo: open.repo, check: open.check, contributor: solver, asked_by: open.contributor, source: { kind: "ask", harness }, created_at: daysAgo(0), id: open.id };
    if (!patch.includes("a = 2")) {
      return { record: makeRecord({ ...base, status: "rejected", rejection: { code: "new_fails", message: "The check still fails." } }), dir: null };
    }
    return { record: makeRecord(base), dir: writeRecord(out, base, {}, patch) };
  },
};
