import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { onTestFinished } from "vitest";

export const COMMIT = "0123456789abcdef0123456789abcdef01234567";

export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "cairn-registry-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

export function writeRecord(dir: string, record: Record<string, unknown> & { id: string }, files: Record<string, string> = {}) {
  const full = {
    title: "Example",
    repo: "https://github.com/example/project",
    commit: COMMIT,
    language: "typescript",
    runtime: "node 22",
    check: "npm test",
    status: "verified",
    contributor: "ada",
    created_at: daysAgo(1),
    ...record,
  };
  const all: Record<string, string> = {
    "record.json": JSON.stringify(full),
    "instruction.md": `# ${full.title}\n`,
    "task.toml": 'schema_version = "1.4"\n',
    "environment/Dockerfile": "FROM node:22-slim\n",
    "solution/change.patch": PATCH,
    "tests/test.sh": "npm test\n",
    ...files,
  };
  for (const [path, content] of Object.entries(all)) {
    const target = join(dir, record.id, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
}

export const PATCH = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -1 +1 @@
-export const a = 1;
+export const a = 2;
`;
