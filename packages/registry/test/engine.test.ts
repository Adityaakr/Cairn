import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { validateRecordDir } from "@cairn/format";
import { test, type TestContext } from "vitest";
import { createApp } from "../src/app.ts";
import { loadEngine } from "../src/engine.ts";
import { Store } from "../src/store.ts";
import { tempDir } from "./helpers.ts";

// Nothing is scripted here. The real engine rebuilds a small project from a Git
// repo on disk and runs its tests in the real sandbox, with no network.

const testFile = (body: string) => `import assert from "node:assert";\nimport { test } from "node:test";\nimport { sum } from "../src/sum.js";\n${body}\n`;
const ADDS = 'test("adds", () => assert.equal(sum(1, 2), 3));';
const NEGATIVE = 'test("adds a negative", () => assert.equal(sum(1, -2), -1));';

function project({ onTestFinished }: TestContext) {
  const root = join(tempDir(onTestFinished), "..", "project");
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=test", "-c", "user.email=test@localhost", "-C", root, ...args], { encoding: "utf8" });
  const write = (files: Record<string, string>) => {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }
  };
  write({
    "package.json": JSON.stringify({ name: "sum", version: "1.0.0", type: "module", license: "MIT", scripts: { test: "node --test test/*.test.js" } }),
    "package-lock.json": JSON.stringify({ name: "sum", version: "1.0.0", lockfileVersion: 3, requires: true, packages: { "": { name: "sum", version: "1.0.0" } } }),
    "src/sum.js": "export const sum = (a, b) => Math.max(0, a + b);\n",
    "test/sum.test.js": testFile(ADDS),
  });
  git("init", "-q");
  git("add", ".");
  git("commit", "-qm", "start");
  /** The diff that `files` makes on top of `base`, leaving the repo as it was. */
  const diff = (files: Record<string, string>, base: Record<string, string> = {}) => {
    write(base);
    git("add", ".");
    write(files);
    const patch = git("diff", "--binary");
    git("reset", "-q", "--hard");
    return patch;
  };
  return { url: pathToFileURL(root).href, commit: git("rev-parse", "HEAD").trim(), diff };
}

async function start(fetchFrom: string, { expect, onTestFinished }: TestContext) {
  const { engine, reason } = await loadEngine({ fetchFrom, cacheDir: join(tempDir(onTestFinished), "..", "cache") });
  expect(reason).toBeNull();
  const store = new Store(tempDir(onTestFinished));
  const { app } = createApp({ store, engine });
  const send = async (path: string, body?: unknown) => {
    const res = await app.request(path, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return (await res.json()) as any;
  };
  return { store, send };
}

const REPO = "https://github.com/example/sum";
const FIX = { "src/sum.js": "export const sum = (a, b) => a + b;\n" };
const ASKED = { "test/sum.test.js": testFile(`${ADDS}\n${NEGATIVE}`) };

test.concurrent("ask with a failing test, and only a change that really passes closes it", { timeout: 120_000 }, async (context) => {
  const { expect } = context;
  const { url, commit, diff } = project(context);
  const { store, send } = await start(url, context);
  const question = { title: "Sum ignores negative numbers", repo: REPO, commit, check: "npm test", language: "typescript", handle: "grace" };

  // The suite passes at this commit, so there is no question yet.
  expect(await send("/ask?wait=1", question)).toMatchObject({ status: "rejected", rejection: { code: "old_passes" } });

  const asked = await send("/ask?wait=1", { ...question, before: diff(ASKED) });
  expect(asked).toMatchObject({ status: "open", error: null });
  const at = `/records/${asked.record_id}`;
  expect(await send(at)).toMatchObject({ status: "open", check: { held_files: ["test/sum.test.js"] } });

  const answer = (handle: string, patch: string) => send(`${at}/answers?wait=1`, { handle, harness: "openhands", model: `${handle}-model`, patch });
  const cheat = await answer("cheat", diff({ "test/sum.test.js": testFile(ADDS) }, ASKED));
  expect(cheat).toMatchObject({ status: "rejected", rejection: { code: "question_changed" } });
  const miss = await answer("miss", diff({ "src/sum.js": "export const sum = (a, b) => Math.max(1, a + b);\n" }, ASKED));
  expect(miss).toMatchObject({ status: "rejected", rejection: { code: "new_fails" } });
  expect((await send(at)).status).toBe("open");

  expect(await answer("ada", diff(FIX, ASKED))).toMatchObject({ status: "verified", error: null });
  const closed = await send(at);
  expect(closed).toMatchObject({ status: "verified", contributor: { handle: "ada" }, asked_by: { handle: "grace" }, source: { kind: "ask", harness: "openhands" }, change: { paths: ["src/sum.js"] } });
  expect(closed.proof.runs.filter((r: any) => r.side === "new").map((r: any) => r.exit_code)).toEqual([0, 0]);
  expect(await validateRecordDir(store.path(asked.record_id))).toMatchObject({ ok: true, errors: [] });

  expect((await send("/search?q=adds+a+negative")).results).toMatchObject([{ id: asked.record_id }]);
  const { solvers, harnesses } = await send("/scoreboard");
  expect(harnesses).toMatchObject([{ name: "openhands", solves: 1, attempts: 3 }]);
  expect(solvers.map((r: any) => [r.name, r.solves])).toEqual([["ada", 1], ["cheat", 0], ["miss", 0]]);
});

test.concurrent("a shared fix is rerun, and one that drops a test is turned down", { timeout: 120_000 }, async (context) => {
  const { expect } = context;
  const { url, commit, diff } = project(context);
  const { send } = await start(url, context);
  const share = (after: string) =>
    send("/records?wait=1", {
      capture: {
        format: "cairn.capture/1",
        title: "Sum ignores negative numbers",
        repo: { url: REPO, commit },
        environment: { language: "typescript" },
        check: { command: "npm test" },
        before: { patch: "before.patch" },
        after: { patch: "after.patch" },
        session: { harness: "claude-code", tool_calls: 12 },
        contributor: { handle: "ada" },
        source: { kind: "session" },
        created_at: new Date().toISOString(),
      },
      files: { "before.patch": diff(ASKED), "after.patch": after },
    });
  // Green because the failing case is gone. This is the case the doc turns down.
  expect(await share(diff({ "test/sum.test.js": testFile(ADDS), "src/sum.js": "export const sum = (a, b) => Math.max(0, b + a);\n" }))).toMatchObject({
    status: "rejected",
    rejection: { code: "test_case_removed" },
  });
  const shared = await share(diff({ ...ASKED, ...FIX }));
  expect(shared).toMatchObject({ status: "verified", error: null });
  expect(await send(`/records/${shared.record_id}`)).toMatchObject({ difficulty: { tool_calls: 12, hard: true }, in_window: true });
});

test.concurrent("when the repo cannot be reached, the solver is not blamed", { timeout: 120_000 }, async (context) => {
  const { expect } = context;
  const { url, commit, diff } = project(context);
  const { store, send } = await start(url, context);
  const { record_id } = await send("/ask?wait=1", { title: "Sum", repo: REPO, commit, check: "npm test", language: "typescript", handle: "grace", before: diff(ASKED) });
  const { engine } = await loadEngine({ fetchFrom: `${url}-gone` });
  const { app } = createApp({ store, engine });
  const res = await app.request(`/records/${record_id}/answers?wait=1`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ handle: "ada", patch: diff(FIX, ASKED) }),
  });
  expect(await res.json()).toMatchObject({ status: "error", rejection: null });
});
