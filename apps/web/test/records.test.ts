import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as files from "@/lib/files";
import { normalize, repoSlug } from "@/lib/normalize";

/** Made-up records, for these tests only. The site itself never ships any. */
const base = {
  format: "cairn.record/1",
  id: "sum-ignores-negatives-0a1b2c3d",
  title: "Sum ignores negative numbers",
  status: "verified",
  rejection: null,
  repo: { url: "https://github.com/example/sum", commit: "a".repeat(40) },
  licence: "MIT",
  environment: { language: "typescript", runtime: { name: "node", version: "22" }, package_manager: "npm", workdir: ".", lockfile: "package-lock.json", install: null, setup: [] },
  check: { command: "npm test", kind: "test", timeout_sec: 600, held_files: ["test/sum.test.ts"], removed_files: [] },
  failure: "AssertionError: expected 0 to be -3\n    at test/sum.test.ts:4:10",
  change: { files: 1, additions: 2, deletions: 1, paths: ["src/sum.ts"] },
  difficulty: { tool_calls: 28, cost_usd: null, minutes: 4, human_nudges: 0, hard: true },
  proof: {
    ran_at: "2026-12-25T10:00:00Z", engine: "0.1.0", platform: "darwin", runtime: "node 22", isolation: { network: "denied", method: "sandbox-exec" }, warnings: [],
    runs: [["old", 1, 1], ["old", 2, 1], ["new", 1, 0], ["new", 2, 0]].map(([side, attempt, exit_code]) => ({ side, attempt, exit_code, timed_out: false, duration_ms: 900, tests: null, log: `proof/${side}-${attempt}.log` })),
  },
  hardening: null,
  contributor: { handle: "ada", kind: "person", url: "javascript:alert(1)" },
  asked_by: null,
  source: { kind: "session", url: null, harness: "claude-code" },
  tags: ["vitest"],
  created_at: "2026-12-20T10:00:00Z",
  window_until: "2999-01-01T00:00:00Z",
};

describe("normalize", () => {
  it("reads the engine's format and keeps unmeasured facts null", () => {
    const r = normalize(base)!;
    expect(r).toMatchObject({ repoName: "example/sum", runtime: "node 22", check: "npm test", inWindow: true });
    expect(r.difficulty).toEqual({ toolCalls: 28, costUsd: null, minutes: 4, humanNudges: 0 });
    expect(r.proof!.runs).toHaveLength(4);
  });

  it("drops links that are not web links", () => {
    expect(normalize(base)!.contributor!.url).toBeNull();
  });

  it("reads the registry's short card", () => {
    const r = normalize({ id: "x1y", title: "T", status: "verified", repo: "https://github.com/a/b.git", commit: "c", check: "pytest", language: "python", contributor: "bo", machine: true, created_at: "2026-12-20T00:00:00Z", in_window: false, opens_at: null })!;
    expect(r).toMatchObject({ repoName: "a/b", check: "pytest", inWindow: false, contributor: { handle: "bo", kind: "machine" }, change: null, proof: null });
  });

  it("opens at once when the contributor skipped the window, and after 90 days when nothing is said", () => {
    expect(normalize({ ...base, window_until: null })!.inWindow).toBe(false);
    const { format: _, window_until: __, ...old } = base;
    expect(normalize(old, Date.parse("2027-03-19T00:00:00Z"))!.inWindow).toBe(true);
    expect(normalize(old, Date.parse("2027-03-21T00:00:00Z"))!.inWindow).toBe(false);
  });

  it("refuses something that is not a record", () => {
    for (const bad of [null, [], {}, { ...base, status: "great" }, { ...base, created_at: "soon" }]) expect(normalize(bad)).toBeNull();
  });

  it("names a repo by its host when it is not on GitHub", () => {
    expect(repoSlug("https://gitlab.com/a/b.git")).toBe("gitlab.com/a/b");
  });
});

describe("reading records from a folder", () => {
  let dir: string;
  const write = (id: string, record: object, extra: Record<string, string> = {}) => {
    for (const [path, body] of Object.entries({ "record.json": JSON.stringify({ ...record, id }), "instruction.md": "# Problem", ...extra })) {
      mkdirSync(join(dir, id, path, ".."), { recursive: true });
      writeFileSync(join(dir, id, path), body);
    }
  };

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "cairn-web-"));
    process.env.CAIRN_RECORDS = dir;
    const task = { "solution/change.patch": "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n", "tests/test.sh": "npm test", "proof/new-1.log": "1 passed" };
    write("fresh-1", base, task);
    write("free-1", { ...base, title: "Path separator breaks glob", failure: "Error: no files matched", window_until: null, created_at: "2026-12-19T10:00:00Z" }, task);
    write("asked-1", { ...base, title: "Import fails on upgrade", status: "open", change: null, proof: null, window_until: null, contributor: { handle: "bo" }, source: { kind: "ask", url: null, harness: null } }, {
      "answers/1.json": JSON.stringify({ id: "1", handle: "cy", harness: "claude-code", model: "some-model", status: "rejected", reason: "It still fails.", submitted_at: "2026-12-21T00:00:00Z" }),
      "answers/2.json": JSON.stringify({ id: "2", handle: "di", harness: "Claude Code", status: "rejected", reason: "It still fails.", submitted_at: "2026-12-22T00:00:00Z" }),
    });
    write("turned-down-1", { ...base, title: "Lint list shrank", status: "rejected", rejection: { code: "test_list_shrunk", message: "Three test files were cut.", details: ["a.test.ts"] } });
    mkdirSync(join(dir, "broken"));
    writeFileSync(join(dir, "broken", "record.json"), "{");
  });
  afterAll(() => {
    delete process.env.CAIRN_RECORDS;
    rmSync(dir, { recursive: true });
  });

  it("lists good records and skips a broken one", () => {
    expect(files.list().map((r) => r.id).sort()).toEqual(["asked-1", "free-1", "fresh-1", "turned-down-1"]);
    expect(files.list({ status: "open" })).toHaveLength(1);
    expect(files.list({ language: "python" })).toHaveLength(0);
  });

  it("holds the runnable task back while it is in the window, but not the write-up", () => {
    const fresh = files.get("fresh-1")!;
    expect(fresh.patch).toContain("+b");
    expect(fresh.withheld).toEqual(["proof/new-1.log", "tests/test.sh"]);
    expect(fresh.logs).toEqual({});
    const free = files.get("free-1")!;
    expect(free.withheld).toEqual([]);
    expect(free.logs["proof/new-1.log"]).toBe("1 passed");
  });

  it("does not leave the folder", () => {
    expect(files.get("../etc")).toBeNull();
  });

  it("finds a record from a pasted error, and shows the line that matched", () => {
    const [hit] = files.search("AssertionError: expected 0 to be -3");
    expect(hit!.failure).toContain("expected 0 to be -3");
    expect(hit!.matched[0]).toContain("AssertionError");
    expect(files.search("no files matched").map((r) => r.id)[0]).toBe("free-1");
    expect(files.search("zebra")).toEqual([]);
  });

  it("builds profiles and the scoreboard from verdicts only", () => {
    expect(files.profile("ADA")).toMatchObject({ handle: "ada", contributions: [{}, {}], solves: [] });
    expect(files.profile("cy")).toMatchObject({ attempts: { total: 1, verified: 0, rejected: 1 } });
    expect(files.profile("nobody")).toBeNull();
    expect(files.profile("bo")).toMatchObject({ asks: [{ id: "asked-1" }], contributions: [] });
    const board = files.scoreboard();
    const once = { rank: 1, solves: 0, attempts: 1, lastSolvedAt: null };
    expect(board.solvers).toEqual([{ ...once, name: "cy" }, { ...once, name: "di" }]);
    // Two spellings of one harness share a row, and an answer with no model stays off the lists that need one.
    expect(board.harnesses).toMatchObject([{ attempts: 2 }]);
    expect(board.models).toEqual([{ ...once, name: "some-model" }]);
    expect(board.agents).toMatchObject([{ name: "claude-code, some-model", attempts: 1 }]);
    expect(board.contributors).toEqual([{ name: "ada", records: 2, machine: false }]);
    expect(board.openRecords).toBe(1);
  });

  it("splits the feed by the window", () => {
    const { fresh, free } = files.feed();
    expect([fresh.map((r) => r.id), free.map((r) => r.id)]).toEqual([["fresh-1"], ["free-1"]]);
  });
});
