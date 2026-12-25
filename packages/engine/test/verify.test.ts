import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { validateRecordDir } from "@cairn/format";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { publish, rebuild, verify, verifyAnswer } from "../src/index.js";
import { ADDS, BROKEN, FIXED, Fixture, NEGATIVE, sumRepo, testFile } from "./fixture.js";

const WITH_TEST = { "test/sum.test.js": testFile(`${ADDS}\n${NEGATIVE}`) };
const SOLVED = { ...WITH_TEST, "src/sum.js": FIXED };

describe.concurrent("a solved session", () => {
  let repo: Fixture;
  beforeAll(() => {
    repo = new Fixture(sumRepo());
  });
  afterAll(() => repo.remove());

  it("is verified, published, and verified again from the record alone", async () => {
    const result = await repo.verify(
      { before: WITH_TEST, after: SOLVED },
      { session: { harness: "claude-code", tool_calls: 28, cost_usd: 1.51, human_nudges: 0, started_at: "2026-12-25T09:56:00Z", ended_at: "2026-12-25T10:00:00Z" } },
    );
    expect(result.rejection).toBeNull();
    const { record } = result;
    expect(record).toMatchObject({
      status: "verified",
      licence: "MIT",
      check: { kind: "test", held_files: ["test/sum.test.js"] },
      change: { files: 1, additions: 1, deletions: 1, paths: ["src/sum.js"] },
      difficulty: { tool_calls: 28, cost_usd: 1.51, minutes: 4, human_nudges: 0, hard: true },
      proof: { isolation: { network: "denied" } },
      window_until: "2027-03-25T10:00:00.000Z",
    });
    const runs = record!.proof!.runs.map((run) => [run.side, run.exit_code === 0, run.tests?.passed, run.tests?.failed]);
    expect(runs).toEqual([
      ["new", true, 2, 0],
      ["old", false, 1, 1],
      ["old", false, 1, 1],
      ["new", true, 2, 0],
    ]);
    expect(record!.failure).toContain("adds a negative");
    expect(JSON.stringify([...result.files])).not.toMatch(/\/Users\/|\/var\/folders|cairn-fixture/);

    const records = join(repo.root, "records");
    const path = await publish(result, records);
    expect(await validateRecordDir(path)).toMatchObject({ ok: true, errors: [] });
    expect(readdirSync(records)).toEqual([record!.id]);

    const again = await verify(path, repo.options);
    expect(again.rejection).toBeNull();
    expect(again.record).toMatchObject({ id: record!.id, status: "verified", title: record!.title, difficulty: record!.difficulty });
    expect(again.files.get("solution/change.patch")).toBe(result.files.get("solution/change.patch"));
    expect(again.files.get("environment/before.patch")).toBe(result.files.get("environment/before.patch"));
    expect(again.files.get("instruction.md")).toContain("Adding a negative number gives zero.");
  });

  it("gives a check a git that works, and keeps this machine's folders out of the logs", async () => {
    const { record, files } = await repo.verify(
      { before: WITH_TEST, after: SOLVED },
      { check: { command: "git --version && echo /private/var/folders/ab/cd12/T/left.txt /var/folders/ab/cd12/T/ && npm test" } },
    );
    expect(record?.status).toBe("verified");
    const logs = [...files].filter(([path]) => path.startsWith("proof/")).map(([, text]) => String(text));
    expect(logs).toHaveLength(4);
    for (const log of logs) {
      expect(log).toMatch(/^git version \d/m);
      expect(log).toContain("/tmp/left.txt /tmp/");
      expect(log).not.toMatch(/git: error|xcrun|var\/folders/);
    }
  });

  it("holds the test still when the test and the fix came together", async () => {
    const { record } = await repo.verify({ after: SOLVED });
    expect(record?.status).toBe("verified");
    // The old code ran with its own tests too, to see which ones existed.
    expect(record?.proof?.runs.map((run) => run.side)).toEqual(["new", "old", "original", "old", "new"]);
    expect(record?.proof?.runs.find((run) => run.side === "original")?.exit_code).toBe(0);
    expect(record?.change?.paths).toEqual(["src/sum.js"]);
  });

  it("builds one side to look into", async () => {
    const target = join(repo.root, "old-side");
    const result = await rebuild(repo.capture({ after: SOLVED }), "old", target, repo.options);
    expect(result.runtime).toMatch(/^node \d+/);
    expect(readFileSync(join(target, "src/sum.js"), "utf8")).toBe(BROKEN);
    expect(readFileSync(join(target, "test/sum.test.js"), "utf8")).toContain("adds a negative");
  });
});

describe("an open record", () => {
  let repo: Fixture;
  let open: string;
  beforeAll(async () => {
    repo = new Fixture(sumRepo());
    const asked = await repo.verify({ before: WITH_TEST }, { source: { kind: "ask" } });
    expect(asked.record).toMatchObject({ status: "open", change: null, check: { held_files: ["test/sum.test.js"] } });
    open = await publish(asked, join(repo.root, "records"));
  });
  afterAll(() => repo.remove());

  const answer = (patch: string) => verifyAnswer(open, { patch, contributor: { handle: "solver", kind: "agent", url: null }, harness: "openhands" }, repo.options);
  const onQuestion = (body: string) => repo.patch({ "src/sum.js": body }, WITH_TEST);

  it("has no solution, and refuses a question whose check passes", async () => {
    expect(existsSync(join(open, "solution"))).toBe(false);
    expect((await repo.verify({}, { source: { kind: "ask" } })).rejection?.code).toBe("old_passes");
  });

  it("turns down an answer that edits the question", async () => {
    const cheat = repo.patch({ "test/sum.test.js": testFile(ADDS), "src/sum.js": FIXED }, WITH_TEST);
    expect((await answer(cheat)).rejection).toMatchObject({ code: "question_changed", details: ["test/sum.test.js"] });
  });

  it("turns down an answer that does not pass", async () => {
    expect((await answer(onQuestion("export const sum = (a, b) => Math.max(1, a + b);\n"))).rejection?.code).toBe("new_fails");
  });

  it("becomes verified under the same id when an answer passes", async () => {
    const result = await answer(onQuestion(FIXED));
    expect(result.record).toMatchObject({ status: "verified", contributor: { handle: "solver" }, asked_by: { handle: "fixture" }, source: { kind: "ask", harness: "openhands" } });
    const path = await publish(result, join(repo.root, "records"));
    expect(path).toBe(open);
    expect(JSON.parse(readFileSync(join(open, "record.json"), "utf8")).status).toBe("verified");
  });
});
