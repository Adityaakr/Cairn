import { expect, test } from "vitest";
import { patchPaths } from "../src/patch.ts";
import { findSecrets } from "../src/secrets.ts";
import { PATCH } from "./helpers.ts";

test("lists the files a change touches", () => {
  expect(patchPaths(PATCH)).toEqual(["src/a.ts"]);
  expect(patchPaths("--- /dev/null\n+++ b/new.ts\n@@ -0,0 +1 @@\n+hello\n")).toEqual(["new.ts"]);
  expect(patchPaths("diff --git a/run.sh b/run.sh\nold mode 100644\nnew mode 100755\n")).toEqual(["run.sh"]);
});

test("a removed line that looks like a header is content", () => {
  expect(patchPaths("--- a/q.sql\n+++ b/q.sql\n@@ -1,2 +1 @@\n--- ../../drop\n keep\n")).toEqual(["q.sql"]);
});

test.each([
  ["a parent path", "--- a/../../x\n+++ b/../../x\n@@ -1 +1 @@\n-a\n+b\n"],
  ["an absolute path", "--- /etc/hosts\n+++ /etc/hosts\n@@ -1 +1 @@\n-a\n+b\n"],
  ["the git folder", "--- /dev/null\n+++ b/.git/hooks/post-checkout\n@@ -0,0 +1 @@\n+x\n"],
  ["a rename out of the tree", "diff --git a/x b/x\nrename from x\nrename to ../x\n"],
  ["a symbolic link", "diff --git a/l b/l\nnew file mode 120000\n--- /dev/null\n+++ b/l\n@@ -0,0 +1 @@\n+/etc\n"],
  ["text that is not a diff", "just change line 4"],
])("refuses %s", (_name, patch) => {
  expect(() => patchPaths(patch)).toThrow();
});

test("spots keys without tripping on ordinary code", () => {
  // Built at run time so no key-shaped string sits in the repo.
  expect(findSecrets(`token = "ghp_${"a1B2".repeat(9)}"`)).toEqual(["GitHub token"]);
  expect(findSecrets(`postgres://admin:${"hunter"}22@db.internal/x`)).toEqual(["password in a URL"]);
  expect(findSecrets(PATCH)).toEqual([]);
  expect(findSecrets('import x from "https://esm.sh/x@1.2.3"; // see http://localhost:3000/a@b')).toEqual([]);
});
