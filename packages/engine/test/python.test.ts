import { afterAll, beforeAll, describe, it } from "vitest";
import { measureDifficulty } from "../src/difficulty.js";
import { Fixture } from "./fixture.js";

const TEST = (body: string) => `import unittest\nfrom total import total\n\n\nclass Total(unittest.TestCase):\n${body}\n`;
const ADDS = "    def test_adds(self):\n        self.assertEqual(total([1, 2]), 3)\n";
const EMPTY = "    def test_empty(self):\n        self.assertEqual(total([]), 0)\n";

describe.concurrent("a Python repo", () => {
  let repo: Fixture;
  const extra = { environment: { language: "python" as const }, check: { command: "python -m unittest" } };
  beforeAll(() => {
    repo = new Fixture({
      "requirements.txt": "# Nothing to install, so this needs no network.\n",
      "total.py": "def total(items):\n    first, *rest = items\n    return first + sum(rest)\n",
      "test_total.py": TEST(ADDS),
    });
  });
  afterAll(() => repo.remove());

  it("is verified", async ({ expect }) => {
    const { record, rejection } = await repo.verify({ after: { "test_total.py": TEST(`${ADDS}\n${EMPTY}`), "total.py": "def total(items):\n    return sum(items)\n" } }, extra);
    expect(rejection).toBeNull();
    expect(record).toMatchObject({ status: "verified", environment: { language: "python" }, check: { kind: "test", held_files: ["test_total.py"] } });
    expect(record?.failure).toContain("ValueError");
  });

  it("is rejected when a test case goes", async ({ expect }) => {
    const { rejection } = await repo.verify({ after: { "test_total.py": TEST(EMPTY), "total.py": "def total(items):\n    return sum(items)\n" } }, extra);
    expect(rejection).toMatchObject({ code: "test_case_removed", details: ["test_total.py: Total.test_adds"] });
  });
});

describe("difficulty", () => {
  const none = { harness: "x", tool_calls: null, cost_usd: null, human_nudges: null, started_at: null, ended_at: null };
  it("says only what was measured", ({ expect }) => {
    expect(measureDifficulty(null)).toBeNull();
    expect(measureDifficulty(none)).toBeNull();
    expect(measureDifficulty({ ...none, cost_usd: 0.4 })).toMatchObject({ cost_usd: 0.4, tool_calls: null, hard: null });
  });
  it("calls ten tool calls hard", ({ expect }) => {
    expect(measureDifficulty({ ...none, tool_calls: 9 })?.hard).toBe(false);
    expect(measureDifficulty({ ...none, tool_calls: 10 })?.hard).toBe(true);
  });
  it("ignores a clock that ran backwards", ({ expect }) => {
    expect(measureDifficulty({ ...none, tool_calls: 1, started_at: "2026-12-25T10:00:00Z", ended_at: "2026-12-25T09:00:00Z" })?.minutes).toBeNull();
  });
});
