import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  recordSchema,
  renderDockerfile,
  renderInstruction,
  renderSolveScript,
  renderTaskToml,
  renderTestScript,
  type CairnRecord,
} from "../src/index.js";

const run = (side: "old" | "new", attempt: number, exit_code: number) => ({
  side,
  attempt,
  exit_code,
  duration_ms: 900,
  tests: { total: 3, passed: exit_code ? 2 : 3, failed: exit_code ? 1 : 0, skipped: 0 },
  log: `proof/${side}-${attempt}.log`,
});

/** A made-up record for tests only. It never goes into records/. */
export function sampleInput() {
  return {
    format: "cairn.record/1",
    id: "sum-ignores-negative-numbers-0a1b2c3d",
    title: "Sum ignores negative numbers",
    status: "verified",
    rejection: null,
    repo: { url: "https://github.com/example/sum", commit: "a".repeat(40) },
    licence: "MIT",
    environment: {
      language: "typescript",
      runtime: { name: "node", version: "22" },
      package_manager: "npm",
      lockfile: "package-lock.json",
    },
    check: { command: "npm test", kind: "test", held_files: ["test/sum.test.ts"] },
    failure: "expected -1 to be 0",
    change: { files: 1, additions: 1, deletions: 1, paths: ["src/sum.ts"] },
    difficulty: { tool_calls: 12, cost_usd: 0.4, minutes: 3, human_nudges: 0, hard: true },
    proof: {
      ran_at: "2026-12-25T10:00:00Z",
      engine: "0.1.0",
      platform: "darwin-arm64",
      runtime: "node 22.23.2",
      isolation: { network: "denied", method: "sandbox-exec" },
      runs: [run("old", 1, 1), run("old", 2, 1), run("new", 1, 0), run("new", 2, 0)],
    },
    contributor: { handle: "sample" },
    source: { kind: "session", harness: "claude-code" },
    created_at: "2026-12-25T10:00:00Z",
    window_until: "2027-03-25T10:00:00Z",
  };
}

export const PATCH = `diff --git a/src/sum.ts b/src/sum.ts
index 1111111..2222222 100644
--- a/src/sum.ts
+++ b/src/sum.ts
@@ -1 +1 @@
-export const sum = (a: number, b: number) => Math.max(0, a + b);
+export const sum = (a: number, b: number) => a + b;
`;

export async function writeSample(root: string, record: CairnRecord = recordSchema.parse(sampleInput())): Promise<string> {
  const dir = join(root, record.id);
  const files: Record<string, string> = {
    "record.json": JSON.stringify(record, null, 2),
    "task.toml": renderTaskToml(record),
    "instruction.md": renderInstruction(record, "Adding a negative number gives zero."),
    "environment/Dockerfile": renderDockerfile(record),
    "environment/before.patch": "",
    "tests/test.sh": renderTestScript(record),
    "tests/files/test/sum.test.ts": "test('adds', () => {});\n",
    "solution/solve.sh": renderSolveScript(record),
    "solution/change.patch": PATCH,
  };
  for (const item of record.proof?.runs ?? []) files[item.log!] = "output\n";
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  return dir;
}
