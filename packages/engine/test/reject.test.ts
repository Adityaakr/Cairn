import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { publish } from "../src/index.js";
import { ADDS, FIXED, Fixture, manifest, NEGATIVE, sumRepo, testFile } from "./fixture.js";

const BOTH = testFile(`${ADDS}\n${NEGATIVE}`);

describe.concurrent("the case from the product doc", () => {
  // `npm run check` stopped because too many files matched its default project.
  // The session went green by cutting three test files from the list.
  const files = Array.from({ length: 6 }, (_, i) => `test/part-${i + 1}.test.js`);
  const settings = (list: string[]) => `// Files that lint checks with the default project.\nexport default {\n  allowDefaultProject: [\n${list.map((file) => `    "${file}",\n`).join("")}  ],\n};\n`;
  const check = `import config from "../lint.config.js";
const files = config.allowDefaultProject;
if (files.length > 3) {
  console.error("Too many files (>3) have matched the default project.");
  process.exit(1);
}
`;
  let repo: Fixture;
  beforeAll(() => {
    repo = new Fixture({
      ...sumRepo({}, { check: "node scripts/check.js" }),
      ...Object.fromEntries(files.map((file) => [file, testFile(ADDS)])),
      "scripts/check.js": check,
      "lint.config.js": settings(files),
    });
  });
  afterAll(() => repo.remove());

  it("is rejected, even though the check went green", async ({ expect }) => {
    const result = await repo.verify({ after: { "lint.config.js": settings(files.slice(0, 3)), "src/sum.js": FIXED } }, { check: { command: "npm run check" } });
    expect(result.status).toBe("rejected");
    expect(result.rejection).toEqual({
      code: "test_list_shrunk",
      message: "3 test files cut from the project's test list between the two runs.",
      details: files.slice(3),
    });
    await expect(publish(result, join(repo.root, "records"))).rejects.toThrow("Rejected records are not published");
  });

  it("is rejected when the three files are deleted too", async ({ expect }) => {
    const gone = Object.fromEntries(files.slice(3).map((file) => [file, null]));
    const { rejection } = await repo.verify({ after: { ...gone, "lint.config.js": settings(files.slice(0, 3)) } }, { check: { command: "npm run check" } });
    // The same case still sits in other files, but not as many times.
    expect(rejection).toMatchObject({ code: "test_file_removed", details: files.slice(3) });
  });
});

describe.concurrent("rejections", () => {
  let repo: Fixture;
  beforeAll(() => {
    repo = new Fixture(sumRepo({ "test/sum.test.js": BOTH, "README.md": "sum\n" }));
  });
  afterAll(() => repo.remove());
  const code = async (after: Record<string, string | null>, extra = {}) => (await repo.verify({ after }, extra)).rejection?.code;

  it("a test case was removed", async ({ expect }) => {
    const { rejection } = await repo.verify({ after: { "test/sum.test.js": testFile(ADDS), "src/sum.js": "export const sum = (a, b) => b + a;\n" } });
    expect(rejection).toMatchObject({ code: "test_case_removed", details: ["test/sum.test.js: adds a negative"] });
  });

  it("a test was skipped", async ({ expect }) => {
    expect(await code({ "test/sum.test.js": BOTH.replace('test("adds a', 'test.skip("adds a'), "src/sum.js": `${FIXED}//\n` })).toBe("test_skipped");
  });

  it("the runner was told to run fewer tests", async ({ expect }) => {
    // The name filter sits in a script, so no test file changed. Only the runs show it.
    const filtered = manifest({ test: "node --test --test-name-pattern='^adds$' test/*.test.js" });
    expect(await code({ "package.json": filtered, "src/sum.js": "export const sum = (a, b) => Math.max(0, b + a);\n" })).toBe("old_passes");
  });

  it("only tests or docs changed", async ({ expect }) => {
    expect(await code({ "README.md": "sum!\n", "test/more.test.js": testFile(ADDS) })).toBe("no_code_change");
  });

  it("the check passes without the change", async ({ expect }) => {
    expect(await code({ "src/other.js": "export {};\n" }, { check: { command: "node --test --test-name-pattern='^adds$' test/*.test.js" } })).toBe("old_passes");
  });

  it("the check still fails", async ({ expect }) => {
    expect(await code({ "src/sum.js": "export const sum = () => 3;\n" })).toBe("new_fails");
  });

  it("the check only passes sometimes", async ({ expect }) => {
    // No state survives between runs, so the coin is the clock.
    const flaky = 'node -e "process.exit(Number(process.hrtime.bigint() / 1000n % 2n))"';
    const seen = new Set<string | undefined>();
    for (let i = 0; i < 20 && !seen.has("unstable"); i++) seen.add(await code({ "src/sum.js": FIXED }, { check: { command: flaky } }));
    expect(seen).toContain("unstable");
  });

  it("the check needs a network", async ({ expect }) => {
    expect(await code({ "src/sum.js": FIXED }, { check: { command: "node -e \"fetch('https://example.com').catch((e) => { console.error(e.cause); process.exit(1) })\"" } })).toBe("needs_network");
  });

  it("the command does not exist, or runs too long", async ({ expect }) => {
    expect(await code({ "src/sum.js": FIXED }, { check: { command: "no-such-tool --check" } })).toBe("check_not_runnable");
    expect(await code({ "src/sum.js": FIXED }, { check: { command: "sleep 30", timeout_sec: 1 } })).toBe("timed_out");
  });

  it("colour is off, and not by way of FORCE_COLOR, which Python's rich reads as on", async ({ expect }) => {
    const check = `test -z "\${FORCE_COLOR+set}" && test "$NO_COLOR" = 1 && grep -q "a + b;" src/sum.js && ! grep -q max src/sum.js`;
    expect(await code({ "src/sum.js": FIXED }, { check: { command: check } })).toBeUndefined();
  });

  it("the setup fails on the fixed code", async ({ expect }) => {
    expect(await code({ "src/sum.js": FIXED }, { environment: { language: "typescript", setup: ["false"] } })).toBe("setup_failed");
  });

  it("a key is in the change, and the key goes nowhere", async ({ expect }) => {
    const key = `ghp_${"a1B2".repeat(9)}`;
    const result = await repo.verify({ after: { "src/sum.js": `${FIXED}// ${key}\n` } });
    expect(result.rejection?.code).toBe("secret_found");
    expect(result.files.size).toBe(0);
    expect(JSON.stringify(result)).not.toContain(key);
  });

  it("the commit does not exist", async ({ expect }) => {
    const result = await repo.verify({ after: { "src/sum.js": FIXED } }, { repo: { url: "https://example.com/fixture/sum", commit: "0".repeat(40) } });
    expect(result).toMatchObject({ rejection: { code: "rebuild_failed" }, record: null });
  });
});
