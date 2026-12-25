import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  isWindowOpen,
  parseCapture,
  parseRecord,
  parseTaskToml,
  patchPaths,
  recordId,
  recordSchema,
  renderDockerfile,
  renderInstruction,
  renderSolveScript,
  renderTaskToml,
  renderTestScript,
  scanSecrets,
  validateRecordDir,
  windowEnd,
} from "../src/index.js";
import { PATCH, sampleInput, writeSample } from "./sample.js";

const errorsOf = (input: unknown) => {
  const result = parseRecord(input);
  return result.ok ? [] : result.errors;
};

describe("record schema", () => {
  it("accepts a verified record and fills defaults", () => {
    const record = recordSchema.parse(sampleInput());
    expect(record.environment.workdir).toBe(".");
    expect(record.check.timeout_sec).toBe(600);
    expect(record.contributor.kind).toBe("person");
  });

  it("refuses verified unless both sides ran twice the right way", () => {
    const passesBefore = sampleInput();
    passesBefore.proof.runs[1]!.exit_code = 0;
    expect(errorsOf(passesBefore)).toEqual(["proof: a verified record needs two runs that fail on the old code"]);

    const oneRun = sampleInput();
    oneRun.proof.runs.pop();
    expect(errorsOf(oneRun)).toEqual(["proof: a verified record needs two runs that pass on the new code"]);
  });

  it("needs a reason to reject, and only then", () => {
    expect(errorsOf({ ...sampleInput(), status: "rejected" })).toEqual(["rejection: a rejected record needs a reason"]);
    const rejection = { code: "old_passes", message: "The check passes without the change." };
    expect(errorsOf({ ...sampleInput(), rejection })).toEqual(["rejection: only a rejected record has a reason"]);
  });

  it("keeps a change out of an open record", () => {
    expect(errorsOf({ ...sampleInput(), status: "open", proof: null })).toEqual(["change: an open record has no change yet"]);
    expect(errorsOf({ ...sampleInput(), status: "open", proof: null, change: null })).toEqual([]);
  });

  it.each([
    "git@github.com:example/sum.git",
    "http://github.com/example/sum",
    "file:///srv/sum",
    "ext::sh -c id",
    "https://user:token@github.com/example/sum",
  ])("refuses the repo URL %s", (url) => {
    expect(errorsOf({ ...sampleInput(), repo: { url, commit: "a".repeat(40) } })).not.toEqual([]);
  });

  it.each(["../x", "/etc/passwd", "a/../../b", ".git/config", "a//b", "a\\b"])("refuses the path %s", (path) => {
    const input = sampleInput();
    input.change.paths = [path];
    expect(errorsOf(input)).toEqual(["change.paths.0: must be a relative path inside the folder"]);
  });
});

describe("capture schema", () => {
  const capture = {
    format: "cairn.capture/1",
    title: "Sum ignores negative numbers",
    repo: { url: "https://github.com/example/sum", commit: "b".repeat(40) },
    environment: { language: "python" },
    check: { command: "pytest -q" },
    contributor: { handle: "sample" },
    source: { kind: "ask" },
    created_at: "2026-12-25T10:00:00Z",
  };

  it("needs little more than the commit, the change and the command", () => {
    const result = parseCapture(capture);
    expect(result).toMatchObject({ ok: true, value: { before: null, after: null, window: true } });
  });

  it("takes a patch or a folder of files, not both", () => {
    expect(parseCapture({ ...capture, after: { patch: "after.patch" } }).ok).toBe(true);
    expect(parseCapture({ ...capture, after: { files: "after", deleted: ["old.py"] } }).ok).toBe(true);
    expect(parseCapture({ ...capture, after: { files: "after", patch: "after.patch" } }).ok).toBe(false);
  });
});

describe("ids and window", () => {
  const base = { title: "Sum: ignores -1!", repo: "https://github.com/example/sum", commit: "a".repeat(40), command: "npm test", change: PATCH };

  it("is stable, readable and tied to the change", () => {
    expect(recordId(base)).toMatch(/^sum-ignores-1-[0-9a-f]{8}$/);
    expect(recordId(base)).toBe(recordId({ ...base }));
    expect(recordId(base)).not.toBe(recordId({ ...base, change: "" }));
    expect(recordId({ ...base, title: "日本語" })).toMatch(/^record-/);
    expect(recordId({ ...base, title: "x".repeat(300) }).length).toBeLessThanOrEqual(80);
  });

  it("opens after 90 days", () => {
    const until = windowEnd("2026-01-01T00:00:00Z");
    expect(until).toBe("2026-04-01T00:00:00.000Z");
    expect(isWindowOpen({ window_until: until }, new Date("2026-03-31T00:00:00Z"))).toBe(false);
    expect(isWindowOpen({ window_until: until }, new Date("2026-04-01T00:00:00Z"))).toBe(true);
    expect(isWindowOpen({ window_until: null })).toBe(true);
  });
});

describe("Harbor files", () => {
  const record = recordSchema.parse(sampleInput());

  it("writes a task.toml that Harbor's fields accept, with the network off for the check", () => {
    const task = parseTaskToml(renderTaskToml(record));
    expect(task.schema_version).toBe("1.4");
    expect(task.task.name).toBe(`cairn/${record.id}`);
    expect(task.verifier.network_mode).toBe("no-network");
  });

  it("puts the final tests back before it runs the check", () => {
    const script = renderTestScript(record);
    expect(script.indexOf("/tests/files/.")).toBeLessThan(script.indexOf("npm test"));
    expect(script).toContain("/logs/verifier/reward.txt");
  });

  it("quotes a command that holds quotes", () => {
    const quoted = recordSchema.parse({ ...sampleInput(), check: { command: "npx vitest -t 'a b'", kind: "test" } });
    expect(renderTestScript(quoted)).toContain(`bash -c 'npx vitest -t '\\''a b'\\'''`);
  });

  it("checks out the exact commit and installs from the lockfile", () => {
    const dockerfile = renderDockerfile(record);
    expect(dockerfile).toContain("a".repeat(40));
    expect(dockerfile).toContain("npm ci");
  });

  it("reinstalls in the solution only when dependencies changed", () => {
    expect(renderSolveScript(record)).not.toContain("npm ci");
    const upgraded = sampleInput();
    upgraded.change.paths = ["package-lock.json", "package.json"];
    expect(renderSolveScript(recordSchema.parse(upgraded))).toContain("npm ci");
  });

  it("fences output that holds backticks", () => {
    const text = renderInstruction({ ...record, failure: "```\nx" }, null);
    expect(text).toContain("````text\n```\nx\n````");
  });
});

describe("patchPaths", () => {
  it("lists changed, renamed and quoted files, and ignores header look-alikes in a hunk", () => {
    const patch = `${PATCH}diff --git a/old.ts b/new.ts
similarity index 100%
rename from old.ts
rename to new.ts
diff --git "a/caf\\303\\251.ts" "b/caf\\303\\251.ts"
index 1..2 100644
--- "a/caf\\303\\251.ts"
+++ "b/caf\\303\\251.ts"
@@ -1,2 +1,2 @@
--- not/a/file
-b
++++ also/not
+c
`;
    expect(patchPaths(patch)).toEqual(["café.ts", "new.ts", "old.ts", "src/sum.ts"]);
  });

  it("sees a file that only changed mode", () => {
    expect(patchPaths("diff --git a/run.sh b/run.sh\nold mode 100644\nnew mode 100755\n")).toEqual(["run.sh"]);
  });
});

describe("scanSecrets", () => {
  it("finds key shapes and never shows them whole", () => {
    // Built at run time so no key shape sits in this file.
    const key = `ghp_${"a1B2".repeat(9)}`;
    const [finding] = scanSecrets(`one\nTOKEN=${key}\n`);
    expect(finding).toMatchObject({ rule: "GitHub token", line: 2 });
    expect(finding!.preview).not.toContain(key.slice(8, 30));
  });

  it("leaves ordinary code and vendor sample keys alone", () => {
    expect(scanSecrets("const skipped = 'sk-short'; https://example.com/a:b@c")).toEqual([]);
    expect(scanSecrets(`${"AKIA"}IOSFODNN7EXAMPLE`)).toEqual([]);
  });
});

describe("validateRecordDir", () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "cairn-format-"));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("passes a complete record", async () => {
    const result = await validateRecordDir(await writeSample(root));
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("names each missing or mismatched file", async () => {
    const dir = await writeSample(root);
    await rm(join(dir, "tests/files"), { recursive: true });
    await rm(join(dir, "proof/new-2.log"));
    await writeFile(join(dir, "solution/change.patch"), PATCH.replaceAll("src/sum.ts", "../sum.ts"));
    const { errors } = await validateRecordDir(dir);
    expect(errors).toContain("tests/files: differs from check.held_files in record.json");
    expect(errors).toContain("proof/new-2.log: missing");
    expect(errors).toContain('solution/change.patch: "../sum.ts" leaves the repo');
  });

  it("refuses links and secrets", async () => {
    const dir = await writeSample(root);
    await symlink("/etc/hosts", join(dir, "tests/hosts"));
    await writeFile(join(dir, "proof/old-1.log"), `key ghp_${"a1B2".repeat(9)}\n`);
    const { errors } = await validateRecordDir(dir);
    expect(errors).toContain("tests/hosts: links are not allowed in a record");
    expect(errors.some((error) => error.startsWith("proof/old-1.log:1: looks like a GitHub token"))).toBe(true);
  });

  it("explains a folder that is not a record", async () => {
    expect((await validateRecordDir(join(root, "none"))).ok).toBe(false);
    expect((await validateRecordDir(root)).errors).toEqual(["record.json: missing"]);
  });
});
