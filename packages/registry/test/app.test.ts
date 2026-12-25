import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import type { Verifier } from "../src/answers.ts";
import { type AppOptions, createApp } from "../src/app.ts";
import { Store } from "../src/store.ts";
import { COMMIT, daysAgo, PATCH, tempDir, writeRecord } from "./helpers.ts";

// These tests cover what the registry does with a verdict. The verdict itself is
// scripted here: a change passes when it contains the marker.
const scripted: Verifier = async ({ patch }) =>
  patch.includes("= 2") ? { verdict: "verified", proof: { runs: 2 } } : { verdict: "rejected", reason: "The check still fails." };
const WRONG = PATCH.replace("= 2", "= 3");

function setup(options: Partial<AppOptions> = {}, dir = tempDir()) {
  const store = new Store(dir);
  const { app, desk } = createApp({ store, verify: scripted, ...options });
  const get = async (path: string, headers = {}) => {
    const res = await app.request(path, { headers });
    return { status: res.status, body: (await res.json()) as any };
  };
  const post = async (path: string, body: unknown, headers = {}) => {
    const res = await app.request(path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any };
  };
  return { dir, store, app, desk, get, post };
}

const question = {
  title: "Date parsing breaks on leap days",
  repo: "https://github.com/example/project.git",
  commit: COMMIT,
  check: "npm test",
  language: "typescript",
  error: "AssertionError: expected 1 to be 2",
  handle: "grace",
};

test("ask, answer wrongly, answer rightly, and the record closes", async () => {
  const { dir, get, post } = setup();
  const asked = await post("/ask", question);
  expect(asked.status).toBe(201);
  expect(asked.body).toMatchObject({ status: "open", asked_by: "grace", contributor: null, repo_name: "example/project" });
  const id = asked.body.id;

  const wrong = await post(`/records/${id}/answers?wait=1`, { handle: "bob", model: "model-a", patch: WRONG });
  expect(wrong.body).toMatchObject({ status: "rejected", reason: "The check still fails." });
  expect((await get(`/records/${id}`)).body.status).toBe("open");

  const right = await post(`/records/${id}/answers?wait=1`, { handle: "ada", model: "model-b", patch: PATCH });
  expect(right.body.status).toBe("verified");

  const closed = await get(`/records/${id}`);
  expect(closed.body).toMatchObject({ status: "verified", contributor: "ada", asked_by: "grace", in_window: true, change: PATCH });
  expect(readFileSync(join(dir, id, "solution/change.patch"), "utf8")).toBe(PATCH);
  expect((await post(`/records/${id}/answers`, { handle: "eve", patch: PATCH })).status).toBe(409);

  const board = (await get("/scoreboard")).body;
  expect(board.solvers).toMatchObject([
    { rank: 1, name: "ada", solves: 1, attempts: 1, solve_rate: 1 },
    { rank: 2, name: "bob", solves: 0, attempts: 1, solve_rate: 0 },
  ]);
  expect(board.models.map((m: any) => m.name)).toEqual(["model-b", "model-a"]);
  expect((await get("/profiles/ADA")).body).toMatchObject({ handle: "ada", solves: [{ id }], contributions: [], credit: { verified_records: 1, earnings_usd: null } });
  expect((await get("/profiles/grace")).body.asks).toHaveLength(1);
});

test("two right answers at once: the first closes it, the second is superseded", async () => {
  const { get, post, desk } = setup();
  const { id } = (await post("/ask", question)).body;
  const [a, b] = await Promise.all([post(`/records/${id}/answers`, { handle: "first", patch: PATCH }), post(`/records/${id}/answers`, { handle: "second", patch: PATCH })]);
  expect([a.status, b.status]).toEqual([202, 202]);
  await desk!.idle();
  const { answers } = (await get(`/records/${id}/answers`)).body;
  expect(answers.map((x: any) => x.status).sort()).toEqual(["superseded", "verified"]);
  expect((await get("/scoreboard")).body.solvers).toHaveLength(1);
});

test("a broken machine is not held against the solver", async () => {
  const { get, post } = setup({ verify: async () => { throw new Error("clone failed"); } });
  const { id } = (await post("/ask", question)).body;
  expect((await post(`/records/${id}/answers?wait=1`, { handle: "ada", patch: PATCH })).body).toMatchObject({ status: "error", reason: "clone failed" });
  expect((await get(`/records/${id}`)).body.status).toBe("open");
  expect((await get("/scoreboard")).body.solvers).toEqual([]);
});

test("answers waiting at shutdown are checked after a restart", async () => {
  const stuck = setup({ verify: () => new Promise(() => {}) });
  const { id } = (await stuck.post("/ask", question)).body;
  await stuck.post(`/records/${id}/answers`, { handle: "ada", patch: PATCH });
  const revived = setup({}, stuck.dir);
  await revived.desk!.idle();
  expect((await revived.get(`/records/${id}`)).body.status).toBe("verified");
});

test("without an engine, asking works and answering says why it cannot", async () => {
  const { dir, post } = setup({ verify: null });
  const { id } = (await post("/ask", question)).body;
  expect((await post(`/records/${id}/answers`, { handle: "ada", patch: PATCH })).status).toBe(503);
  expect(existsSync(join(dir, id, "answers"))).toBe(false);
});

test("the same question twice lands on one record", async () => {
  const { post } = setup();
  const first = await post("/ask", question);
  const again = await post("/ask", { ...question, title: "Leap day bug", handle: "someone" });
  expect(again).toMatchObject({ status: 200, body: { created: false, id: first.body.id, asked_by: "grace" } });
});

test.each([
  ["a private host", { repo: "https://git.internal/a/b" }],
  ["a local path", { repo: "file:///etc" }],
  ["credentials in the URL", { repo: "https://user:pw@github.com/a/b" }],
  ["a branch in place of a commit", { commit: "main" }],
  ["an option in place of a commit", { commit: "--upload-pack=x" }],
  ["a two-line check", { check: "npm test\nrm -rf x" }],
  ["a language outside v1", { language: "cobol" }],
  ["a handle with a slash", { handle: "../x" }],
  ["a secret in the output", { error: `key ghp_${"a1B2".repeat(9)}` }],
])("ask refuses %s", async (_name, change) => {
  const { post, store } = setup();
  expect((await post("/ask", { ...question, ...change })).status).toBe(422);
  expect(store.all()).toEqual([]);
});

test("an answer that writes outside the project never reaches the engine", async () => {
  const verify = vi.fn(scripted);
  const { post } = setup({ verify });
  const { id } = (await post("/ask", question)).body;
  const res = await post(`/records/${id}/answers`, { handle: "eve", patch: PATCH.replaceAll("src/a.ts", "../../a.ts") });
  expect(res.status).toBe(422);
  expect(verify).not.toHaveBeenCalled();
});

test("a web page on another origin cannot make this machine run code", async () => {
  const { app, post } = setup({ webOrigins: ["http://localhost:3000"], hosts: ["localhost"] });
  const host = { host: "localhost:8787" };
  expect((await post("/ask", question, { ...host, origin: "https://evil.example" })).status).toBe(403);
  expect((await post("/ask", question, { host: "evil.example" })).status).toBe(421);
  const plain = await app.request("/ask", { method: "POST", headers: { ...host, "content-type": "text/plain" }, body: JSON.stringify(question) });
  expect(plain.status).toBe(415);
  expect((await post("/ask", question, { ...host, origin: "http://localhost:3000" })).status).toBe(201);
  const preflight = await app.request("/ask", { method: "OPTIONS", headers: { ...host, origin: "https://evil.example", "access-control-request-method": "POST" } });
  expect(preflight.headers.get("access-control-allow-origin")).toBeNull();
});

test("inside the window the write-up is public and the task is for buyers", async () => {
  const dir = tempDir();
  writeRecord(dir, { id: "fresh", created_at: daysAgo(10) }, { "tests/hidden.test.ts": "secret" });
  writeRecord(dir, { id: "older", created_at: daysAgo(91) });
  writeRecord(dir, { id: "opened", created_at: daysAgo(2), window_until: daysAgo(2) });
  writeRecord(dir, { id: "refused", status: "rejected", rejected_reason: "Three test files disappeared between the two runs." });
  const { get } = setup({ buyerKeys: ["buyer-one"] }, dir);
  const buyer = { authorization: "Bearer buyer-one" };

  const page = (await get("/records/fresh")).body;
  expect(page).toMatchObject({ in_window: true, change: PATCH, files: ["instruction.md", "record.json", "solution/change.patch"] });
  expect(page.withheld).toContain("tests/hidden.test.ts");
  expect(JSON.stringify(page)).not.toContain('secret');

  const blocked = await get("/records/fresh/task");
  expect(blocked.status).toBe(403);
  expect(Date.parse(blocked.body.opens_at)).toBeGreaterThan(Date.now());
  expect((await get("/records/fresh/task", { authorization: "Bearer guess" })).status).toBe(403);
  expect((await get("/records/fresh/task", buyer)).body.files["tests/hidden.test.ts"]).toBe("secret");
  expect((await get("/records/older/task")).body.files["tests/test.sh"]).toBe("npm test\n");

  const feed = (await get("/feed")).body;
  expect(feed.fresh.map((r: any) => r.id)).toEqual(["fresh"]);
  expect(feed.free.map((r: any) => r.id).sort()).toEqual(["older", "opened"]);

  expect((await get("/feed/export")).status).toBe(401);
  const [paid] = (await get("/feed/export", buyer)).body;
  expect(paid).toMatchObject({ name: "cairn-fresh", tasks: [{ name: "fresh", path: "records/fresh" }] });
  expect(Object.keys(paid.tasks[0].files)).toEqual(expect.arrayContaining(["task.toml", "instruction.md", "environment/Dockerfile", "solution/change.patch", "tests/test.sh"]));
  expect((await get("/feed/export?window=free")).body[0].tasks).toHaveLength(2);
});

test("with no buyer keys set, no key opens the feed", async () => {
  const { get } = setup();
  expect((await get("/feed/export", { authorization: "Bearer " })).status).toBe(401);
  expect((await get("/feed/export", { authorization: "Bearer undefined" })).status).toBe(401);
});

test("a folder that is not a record is reported, and the rest still load", async () => {
  const dir = tempDir();
  writeRecord(dir, { id: "good" });
  writeRecord(dir, { id: "bad", status: "maybe" });
  const { get } = setup({}, dir);
  const health = (await get("/health")).body;
  expect(health.records).toBe(1);
  expect(health.unreadable).toMatchObject([{ id: "bad" }]);
});

test("lists page and filter, search returns cards, unknown ids are 404", async () => {
  const dir = tempDir();
  writeRecord(dir, { id: "one", created_at: daysAgo(3) });
  writeRecord(dir, { id: "two", created_at: daysAgo(2), language: "python", title: "Timezone offset lost" });
  const { get } = setup({}, dir);
  expect((await get("/records?limit=1")).body).toMatchObject({ total: 2, records: [{ id: "two" }] });
  expect((await get("/records?language=python")).body.total).toBe(1);
  expect((await get("/search?q=timezone+offset")).body.results).toMatchObject([{ id: "two", matched: ["title", "instruction"] }]);
  expect((await get("/search?q=")).body.results).toEqual([]);
  expect((await get("/records/nope")).status).toBe(404);
  expect((await get("/records/..%2F..%2Fetc")).status).toBe(404);
  expect((await get("/profiles/nobody")).status).toBe(404);
});
