import { describe, expect, it } from "vitest";
import { parseDiff, splitRows, wordDiff } from "@/lib/diff";
import { withMarks } from "@/lib/highlight";

const PATCH = `diff --git a/src/sum.ts b/src/sum.ts
index 1111111..2222222 100644
--- a/src/sum.ts
+++ b/src/sum.ts
@@ -1,4 +1,5 @@ export function sum
 export function sum(xs: number[]) {
--- a counter that looks like a header
-  return xs.reduce((a, b) => a + b);
+  // start at zero
+  const start = 0;
+  return xs.reduce((a, b) => a + b, 0);
 }
diff --git a/old.ts b/old.ts
deleted file mode 100644
--- a/old.ts
+++ /dev/null
@@ -1 +0,0 @@
-gone
\\ No newline at end of file
diff --git a/a.ts b/b.ts
similarity index 100%
rename from a.ts
rename to b.ts
diff --git a/logo.png b/logo.png
new file mode 100644
Binary files /dev/null and b/logo.png differ
`;

describe("parseDiff", () => {
  const files = parseDiff(PATCH);

  it("reads each file with its kind and counts", () => {
    expect(files.map((f) => [f.path, f.kind, f.additions, f.deletions, f.binary])).toEqual([
      ["src/sum.ts", "changed", 3, 2, false],
      ["old.ts", "deleted", 0, 1, false],
      ["b.ts", "renamed", 0, 0, false],
      ["logo.png", "added", 0, 0, true],
    ]);
  });

  it("numbers lines on both sides", () => {
    const lines = files[0]!.hunks[0]!.lines;
    expect(lines.map((l) => [l.type, l.oldNo, l.newNo])).toEqual([
      ["context", 1, 1],
      ["del", 2, null],
      ["del", 3, null],
      ["add", null, 2],
      ["add", null, 3],
      ["add", null, 4],
      ["context", 4, 5],
    ]);
  });

  it("does not take a removed line that starts with dashes for a new file", () => {
    expect(files[0]!.hunks[0]!.lines[1]!.text).toBe("-- a counter that looks like a header");
  });

  it("reads a patch with no git header, and paths Git had to quote", () => {
    const [f] = parseDiff('--- a/x.py\n+++ b/x.py\n@@ -1 +1 @@\n-a = 1\n+a = 2\n');
    expect(f).toMatchObject({ path: "x.py", additions: 1, deletions: 1 });
    const [q] = parseDiff('diff --git "a/caf\\303\\251.ts" "b/caf\\303\\251.ts"\n--- "a/caf\\303\\251.ts"\n+++ "b/caf\\303\\251.ts"\n@@ -1 +1 @@\n-a\n+b\n');
    expect(q!.path).toBe("café.ts");
  });

  it("returns nothing for text that is not a diff", () => {
    expect(parseDiff("hello\nworld")).toEqual([]);
  });

  it("lines up removed and added lines side by side", () => {
    const rows = splitRows(files[0]!.hunks[0]!.lines);
    expect(rows.length).toBe(5);
    expect(rows[3]).toMatchObject({ left: null, right: { type: "add", newNo: 4 } });
  });
});

describe("wordDiff", () => {
  it("marks only what changed", () => {
    const [a, b] = wordDiff("const limit = 10;", "const limit = 25;");
    expect(a.map(([x, y]) => "const limit = 10;".slice(x, y))).toEqual(["10"]);
    expect(b.map(([x, y]) => "const limit = 25;".slice(x, y))).toEqual(["25"]);
  });

  it("marks nothing when the lines have little in common", () => {
    expect(wordDiff("import a from 'b'", "}")).toEqual([[], []]);
  });

  it("cuts a token at the edge of a mark without losing text", () => {
    const cut = withMarks([{ text: "abcdef", kind: "str" }, { text: "gh", kind: "" }], [[2, 4], [6, 7]]);
    expect(cut.map((t) => [t.text, t.mark])).toEqual([["ab", false], ["cd", true], ["ef", false], ["g", true], ["h", false]]);
  });
});
