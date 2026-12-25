import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { validateRecordDir } from "@cairn/format";
import { afterAll, beforeAll, describe, it } from "vitest";
import { hardenFromEnv, publish, type ModelProvider, type ModelRequest } from "../src/index.js";
import { ADDS, FIXED, Fixture, NEGATIVE, sumRepo, testFile } from "./fixture.js";

/** Stands in for a model: gives the listed replies in turn and keeps what it was asked. */
function scripted(name: string, ...replies: unknown[]): ModelProvider & { asked: ModelRequest[] } {
  const asked: ModelRequest[] = [];
  return {
    name,
    asked,
    async complete(request) {
      asked.push(request);
      return replies[Math.min(asked.length, replies.length) - 1];
    },
  };
}

const hiddenTest = (body: string) => ({ path: "test/hidden.test.js", content: testFile(body), command: "node --test test/hidden.test.js" });
const GOOD = hiddenTest('test("more negatives", () => assert.equal(sum(-4, -5), -9));');
const change = (path: string, content: string) => ({ files: [{ path, content }] });
const SPECIAL_CASE = change("src/sum.js", "export const sum = (a, b) => (b === -2 ? -1 : Math.max(0, a + b));\n");
const STATES = { before: { "test/sum.test.js": testFile(`${ADDS}\n${NEGATIVE}`) }, after: { "test/sum.test.js": testFile(`${ADDS}\n${NEGATIVE}`), "src/sum.js": FIXED } };

describe.concurrent("hardening", () => {
  let repo: Fixture;
  beforeAll(() => {
    repo = new Fixture(sumRepo());
  });
  afterAll(() => repo.remove());

  it("is off unless a key is set", async ({ expect }) => {
    expect(await hardenFromEnv({})).toBeNull();
    expect(await hardenFromEnv({ ANTHROPIC_API_KEY: "not-ours-to-use" })).toBeNull();
    expect((await repo.verify(STATES)).record?.hardening ?? null).toBeNull();
  });

  it("keeps a record whose hidden test catches the cheat, and keeps that test out of it", async ({ expect }) => {
    const writer = scripted("writer", GOOD);
    const attacker = scripted("attacker", SPECIAL_CASE);
    const result = await repo.verify(STATES, {}, { harden: { writer, attacker } });
    expect(result.record).toMatchObject({ status: "verified", hardening: { writer: "writer", attacker: "attacker", attempts: 2, hidden_test_included: false } });
    expect(JSON.stringify([...result.files])).not.toContain("more negatives");
    // The attacker sees the bug and the check, never the fix.
    expect(writer.asked[0]!.prompt).toContain("(a, b) => a + b");
    expect(attacker.asked.map((request) => request.prompt).join()).not.toMatch(/\(a, b\) => a \+ b|more negatives/);

    const hidden = join(repo.root, "hidden");
    const records = join(repo.root, "records");
    await expect(publish(result, records, { hiddenDir: join(records, "hidden") })).rejects.toThrow();
    const path = await publish(result, records, { hiddenDir: hidden });
    expect(await validateRecordDir(path)).toMatchObject({ ok: true, errors: [] });
    expect(existsSync(join(path, "tests/hidden.sh"))).toBe(false);
    expect(readdirSync(hidden)).toEqual([result.record!.id]);
  });

  it("drops a record that can be passed without solving it", async ({ expect }) => {
    const weak = hiddenTest('test("same input", () => assert.equal(sum(1, -2), -1));');
    const result = await repo.verify(STATES, {}, { harden: { writer: scripted("writer", weak), attacker: scripted("attacker", SPECIAL_CASE) } });
    expect(result.rejection?.code).toBe("cheatable");
  });

  it("does not count a cheat that edits a test, or one the check stops", async ({ expect }) => {
    const attacker = scripted("attacker", change("test/sum.test.js", testFile(ADDS)), change("src/sum.js", "export const sum = () => 3;\n"));
    const result = await repo.verify(STATES, {}, { harden: { writer: scripted("writer", GOOD), attacker } });
    expect(result.status).toBe("verified");
    expect(attacker.asked[1]!.prompt).toContain("which is a test");
  });

  it("sends the writer back until its test tells old from new, and then gives up", async ({ expect }) => {
    const passesOnOld = hiddenTest(ADDS);
    const failsOnNew = hiddenTest('test("wrong", () => assert.equal(sum(1, 1), 3));');
    const writer = scripted("writer", passesOnOld, failsOnNew, GOOD);
    expect((await repo.verify(STATES, {}, { harden: { writer, attacker: scripted("attacker", SPECIAL_CASE) } })).status).toBe("verified");
    expect(writer.asked).toHaveLength(3);
    await expect(repo.verify(STATES, {}, { harden: { writer: scripted("writer", passesOnOld), attacker: scripted("attacker", SPECIAL_CASE) } })).rejects.toThrow("No hidden test told the old code");
  });
});
