import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { CaptureInput } from "@cairn/format";
import { verify, type VerifyOptions, type VerifyResult } from "../src/index.js";

export type Files = Record<string, string | null>;

const git = (dir: string, ...args: string[]) =>
  execFileSync("git", ["-C", dir, "-c", "user.name=fixture", "-c", "user.email=fixture@localhost", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], {
    encoding: "utf8",
  });

function write(dir: string, files: Files): void {
  for (const [path, content] of Object.entries(files)) {
    const target = join(dir, path);
    if (content === null) rmSync(target, { force: true });
    else {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
  }
}

/** A small repo on disk with one commit, and captures made from edits to it. */
export class Fixture {
  readonly root = realpathSync(mkdtempSync(join(tmpdir(), "cairn-fixture-")));
  readonly dir = join(this.root, "repo");
  readonly commit: string;
  private captures = 0;

  constructor(files: Files) {
    mkdirSync(this.dir);
    git(this.dir, "init", "-q", "-b", "main");
    write(this.dir, files);
    git(this.dir, "add", "-A");
    git(this.dir, "commit", "-qm", "start");
    this.commit = git(this.dir, "rev-parse", "HEAD").trim();
  }

  get options(): VerifyOptions {
    return { fetchFrom: `file://${this.dir}`, cacheDir: join(this.root, "cache") };
  }

  /** The patch from the commit, or from the commit plus `from`, to these edits. Synchronous, so cases can share a repo. */
  patch(edits: Files, from: Files = {}): string {
    write(this.dir, from);
    git(this.dir, "add", "-A");
    const start = git(this.dir, "write-tree").trim();
    write(this.dir, edits);
    git(this.dir, "add", "-A");
    const patch = git(this.dir, "diff", "--cached", "--binary", start);
    git(this.dir, "reset", "-q", "--hard");
    return patch;
  }

  capture(states: { before?: Files; after?: Files }, extra: Partial<CaptureInput> = {}): string {
    const dir = join(this.root, `capture-${++this.captures}`);
    mkdirSync(dir);
    if (states.before) writeFileSync(join(dir, "before.patch"), this.patch(states.before));
    if (states.after) writeFileSync(join(dir, "after.patch"), this.patch(states.after));
    const capture: CaptureInput = {
      format: "cairn.capture/1",
      title: "Sum ignores negative numbers",
      problem: "Adding a negative number gives zero.",
      repo: { url: "https://example.com/fixture/sum", commit: this.commit },
      environment: { language: "typescript" },
      check: { command: "npm test", timeout_sec: 60 },
      before: states.before ? { patch: "before.patch" } : null,
      after: states.after ? { patch: "after.patch" } : null,
      contributor: { handle: "fixture" },
      source: { kind: "session" },
      created_at: "2026-12-25T10:00:00Z",
      ...extra,
    };
    writeFileSync(join(dir, "capture.json"), JSON.stringify(capture));
    return dir;
  }

  verify(states: { before?: Files; after?: Files }, extra?: Partial<CaptureInput>, options: VerifyOptions = {}): Promise<VerifyResult> {
    return verify(this.capture(states, extra), { ...this.options, ...options });
  }

  remove(): void {
    rmSync(this.root, { recursive: true, force: true });
  }
}

const manifest = (scripts: Record<string, string>) => `${JSON.stringify({ name: "sum", version: "1.0.0", type: "module", license: "MIT", scripts }, null, 2)}\n`;
const LOCK = `${JSON.stringify({ name: "sum", version: "1.0.0", lockfileVersion: 3, requires: true, packages: { "": { name: "sum", version: "1.0.0" } } }, null, 2)}\n`;

export const BROKEN = "export const sum = (a, b) => Math.max(0, a + b);\n";
export const FIXED = "export const sum = (a, b) => a + b;\n";
export const testFile = (body: string) => `import assert from "node:assert";\nimport { test } from "node:test";\nimport { sum } from "../src/sum.js";\n\n${body}\n`;
export const ADDS = 'test("adds", () => assert.equal(sum(1, 2), 3));';
export const NEGATIVE = 'test("adds a negative", () => assert.equal(sum(1, -2), -1));';

/** A package with no dependencies, so its install needs no network. */
export const sumRepo = (extra: Files = {}, scripts: Record<string, string> = { test: "node --test test/*.test.js" }): Files => ({
  "package.json": manifest(scripts),
  "package-lock.json": LOCK,
  "src/sum.js": BROKEN,
  "test/sum.test.js": testFile(ADDS),
  ...extra,
});
export { manifest };
