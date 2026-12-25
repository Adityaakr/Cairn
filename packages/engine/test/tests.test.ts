import { describe, expect, it } from "vitest";
import { expand, planCheck, splitCommands } from "../src/command.js";
import { missingTests, readOutput, readReport } from "../src/report.js";
import { isDocPath, isTestPath, readCases, readTestList, stripComments } from "../src/tests.js";
import { excerpt } from "../src/prove.js";

const names = (path: string, source: string) => readCases(path, source).map((item) => (item.skipped ? `~${item.name}` : item.name));

describe("which files are tests", () => {
  it.each(["src/a.test.ts", "a.spec.tsx", "test/helper.ts", "packages/x/__tests__/a.ts", "tests/conftest.py", "test_a.py", "pkg/a_test.py", "conftest.py", "src/__snapshots__/a.snap", "src/tests.py"])("%s is", (path) => {
    expect(isTestPath(path)).toBe(true);
  });
  it.each(["src/contest.ts", "src/latest/a.ts", "src/testing.ts", "attestation.py", "package.json", "src/spec.ts"])("%s is not", (path) => {
    expect(isTestPath(path)).toBe(false);
  });
  it("knows docs from code", () => {
    expect(["README.md", "docs/a.ts", "CHANGELOG.md", ".changeset/a.md", "LICENSE"].every(isDocPath)).toBe(true);
    expect(["requirements.txt", "requirements/dev.txt", "src/readme.ts"].some(isDocPath)).toBe(false);
  });
});

describe("reading test cases", () => {
  it("finds JavaScript cases, tables and skips", () => {
    const source = `
      describe("group", () => {
        it('one', () => {});
        test.each([[1, "x"], [2, "y"]])("row %i", () => {});
        test.each\`a | b\`("tagged", () => {});
        it.skip("later", () => {});
        xit("old style", () => {});
        // it("commented out", () => {});
        /* test("also out", () => {}); */
        it("has // no comment", () => {});
        const matched = /it("regex")/.test("not a case");
        pattern.test("also not a case");
      });`;
    expect(names("a.test.ts", source)).toEqual(["one", "row %i", "tagged", "~later", "~old style", "has // no comment"]);
  });

  it("finds Python cases, classes and skips", () => {
    const source = `
import pytest

def test_one():
    """def test_in_docstring(): pass"""

# def test_commented(): pass
@pytest.mark.skip(reason="x")
def test_skipped(): ...

@pytest.mark.skipif(sys.platform == "win32", reason="x")
@pytest.mark.parametrize(
    "a",
    [1, 2],
)
async def test_conditional(a): ...

class TestThing:
    def test_inner(self): ...
    def helper(self): ...

@unittest.skip("x")
class TestOff(unittest.TestCase):
    def test_off(self): ...

def test_last(): ...
`;
    expect(names("test_a.py", source)).toEqual(["test_one", "~test_skipped", "test_conditional", "TestThing.test_inner", "~TestOff.test_off", "test_last"]);
  });

  it("keeps strings when it drops comments", () => {
    expect(stripComments(`a("http://x") // gone\nb('#')`, false)).toBe(`a("http://x") \nb('#')`);
    expect(stripComments(`a = "#1" # gone`, true)).toBe(`a = "#1" `);
  });
});

describe("reading a settings file's test list", () => {
  const files = ["test/a.test.ts", "test/b.test.ts", "tests/test_x.py", "tests/slow/test_y.py"];
  const read = (path: string, source: string) => {
    const list = readTestList(path, source, files);
    return { listed: [...list.listed].sort(), excluded: [...list.excluded].sort() };
  };

  it("reads JavaScript, and skips what is commented out", () => {
    const source = `export default defineConfig({ parserOptions: { projectService: { allowDefaultProject: [
      "test/a.test.ts",
      // "test/b.test.ts",
    ] } }, ignores: ["dist", "test/b.test.ts"] });`;
    expect(read("eslint.config.js", source)).toEqual({ listed: ["test/a.test.ts"], excluded: ["test/b.test.ts"] });
  });

  it("reads JSON patterns relative to the file", () => {
    expect(read("tsconfig.json", `{ "include": ["src", "test/*.ts"], "exclude": ["test/b.test.ts"] }`)).toEqual({ listed: ["test/a.test.ts", "test/b.test.ts"], excluded: ["test/b.test.ts"] });
    expect(read("test/tsconfig.json", `{ "include": ["./a.test.ts"] }`).listed).toEqual(["test/a.test.ts"]);
  });

  it("reads files named in a script", () => {
    const script = `{ "scripts": { "test": "vitest run test/a.test.ts --exclude test/b.test.ts" } }`;
    expect(read("package.json", script)).toEqual({ listed: ["test/a.test.ts"], excluded: ["test/b.test.ts"] });
  });

  it("does not take a script called test for the test folder", () => {
    expect(read("package.json", `{ "scripts": { "test": "vitest" }, "keywords": ["test"] }`)).toEqual({ listed: [], excluded: [] });
  });

  it("reads TOML and INI", () => {
    const toml = `[tool.pytest.ini_options]\ntestpaths = ["tests"]\naddopts = "--ignore=tests/slow"\n`;
    expect(read("pyproject.toml", toml)).toEqual({ listed: ["tests/slow/test_y.py", "tests/test_x.py"], excluded: ["tests/slow/test_y.py"] });
    expect(read("pytest.ini", `[pytest]\ntestpaths =\n    tests\nnorecursedirs = slow tests/slow\n`)).toEqual({ listed: ["tests/slow/test_y.py", "tests/test_x.py"], excluded: ["tests/slow/test_y.py"] });
  });
});

describe("the check command", () => {
  it("splits on shell operators outside quotes", () => {
    expect(splitCommands(`tsc && vitest -t "a && b"; echo 'x|y' | cat`)).toEqual(["tsc", `vitest -t "a && b"`, "echo 'x|y'", "cat"]);
  });

  it("follows scripts, their hooks and wrappers", () => {
    const scripts = { check: "npm run lint && pnpm test:unit", lint: "eslint .", "test:unit": "cross-env CI=1 vitest run", "pretest:unit": "tsc" };
    expect(expand("npm run check", scripts)).toEqual({ leaves: ["eslint .", "tsc", "vitest run"], scripts: ["check", "lint", "pretest:unit", "test:unit"] });
  });

  it.each([
    ["npm test", { test: "vitest run" }, "npm test -- --reporter"],
    ["pnpm test", { test: "vitest run" }, "pnpm test --reporter"],
    ["npm test", { test: "npm run unit", unit: "vitest run" }, "npm test -- -- --reporter"],
    ["npm test -- a.test.ts", { test: "vitest run" }, "npm test -- a.test.ts --reporter"],
    ["npx vitest run", {}, "npx vitest run --reporter"],
  ])("asks for a report through %s", (command, scripts, expected) => {
    const plan = planCheck(command, scripts as Record<string, string>, "/r");
    expect(plan.runner).toBe("vitest");
    expect(plan.instrumented.startsWith(expected)).toBe(true);
  });

  it("leaves a command alone when the runner is not last", () => {
    expect(planCheck("npm test", { test: "vitest run && echo done" }, "/r").instrumented).toBe("npm test");
  });

  it("asks pytest through its own variable", () => {
    const plan = planCheck("uv run pytest -q", {}, "/r");
    expect(plan).toMatchObject({ runner: "pytest", kind: "test", instrumented: "uv run pytest -q" });
    expect(plan.env.PYTEST_ADDOPTS).toContain("--junitxml=/r");
  });

  it.each([["tsc --noEmit", "types"], ["npx eslint .", "lint"], ["python -m mypy src", "types"], ["python3 -m unittest", "test"], ["make all", "other"]])("%s is %s", (command, kind) => {
    expect(planCheck(command, {}, "/r").kind).toBe(kind);
  });
});

describe("reading results", () => {
  it.each([
    [" Tests  1 failed | 4 passed | 2 skipped (7)", [4, 1, 2]],
    ["Tests:       1 failed, 1 todo, 4 passed, 6 total", [4, 1, 1]],
    ["==== 1 failed, 4 passed, 2 xfailed, 1 error in 0.12s ====", [4, 2, 2]],
    ["3 passed, 1 warning in 0.01s", [3, 0, 0]],
    ["Ran 5 tests in 0.001s\n\nFAILED (failures=1, errors=1, skipped=1)", [2, 2, 1]],
    ["  4 passing (12ms)\n  1 failing", [4, 1, 0]],
  ])("%s", (output, [passed, failed, skipped]) => {
    expect(readOutput(output)?.counts).toMatchObject({ passed, failed, skipped });
  });

  it("says nothing about output it does not know", () => {
    expect(readOutput("All good, 3 files checked")).toBeNull();
  });

  it("reads pytest XML and leaves out files that could not load", () => {
    const xml = `<testsuites><testsuite><testcase classname="tests.test_a.TestX" name="test_b[&quot;1&quot;]" file="tests/test_a.py"><failure message="m">x</failure></testcase><testcase classname="tests.test_a" name="test_c" file="tests/test_a.py" /><testcase classname="" name="tests.test_z"><error message="collection failure">x</error></testcase></testsuite></testsuites>`;
    expect(readReport("pytest", xml, "/r")?.results).toEqual([
      { name: 'TestX.test_b["1"]', file: "tests/test_a.py", outcome: "failed" },
      { name: "test_c", file: "tests/test_a.py", outcome: "passed" },
    ]);
  });

  const report = (...items: string[]) => {
    const results = items.map((item) => ({ name: item.replace(/^~/, ""), file: null, outcome: item.startsWith("~") ? ("skipped" as const) : ("passed" as const) }));
    return { counts: { total: results.length, passed: 0, failed: 0, skipped: 0 }, results };
  };

  it("names tests that went missing or were skipped", () => {
    expect(missingTests(report("a", "b", "c"), report("a", "~b", "d"))).toEqual({ gone: ["c"], skipped: ["b"] });
    expect(missingTests(report("a", "~b"), report("a", "~b", "c"))).toEqual({ gone: [], skipped: [] });
    expect(missingTests(report("test_a[1]", "test_a[2]"), report("test_a[3]", "test_a[4]"))).toEqual({ gone: [], skipped: [] });
    expect(missingTests(report("test_a[1]", "test_a[2]"), report("test_a[1]"))).toEqual({ gone: ["test_a"], skipped: [] });
  });

  it("falls back to totals when there are no names", () => {
    const totals = (total: number) => ({ counts: { total, passed: total, failed: 0, skipped: 0 }, results: null });
    expect(missingTests(totals(5), totals(4)).gone).toEqual(["5 tests before, 4 after"]);
    expect(missingTests(totals(4), totals(5)).gone).toEqual([]);
  });

  it("keeps the useful end of a failure", () => {
    expect(excerpt("AssertionError: 0 is not -1\n\n\n\n   Duration  1.2s\nnpm error code 1\nnpm error path /app\n")).toBe("AssertionError: 0 is not -1");
  });
});
