import { expect, test } from "vitest";
import { SearchIndex } from "../src/search.ts";
import { Store } from "../src/store.ts";
import { normaliseError, terms } from "../src/text.ts";
import { COMMIT, daysAgo, tempDir, writeRecord } from "./helpers.ts";

function library() {
  const dir = tempDir();
  writeRecord(dir, {
    id: "lint-default-project",
    title: "Lint stops because more than 80 files match its default project",
    repo: { url: "https://github.com/acme/tools", commit: COMMIT },
    check: { command: "npm run check", kind: "test", held_files: [] },
    failure: "Parsing error: Too many files (>80) have matched the default project.\nHaving many files run with the default project is known to cause performance issues",
  });
  writeRecord(dir, {
    id: "esm-extension",
    title: "Import fails without a file extension",
    check: { command: "npx vitest run", kind: "test", held_files: [] },
    failure: "Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/home/ci/app/dist/utils' imported from /home/ci/app/dist/index.js",
  });
  writeRecord(dir, {
    id: "pydantic-validator",
    title: "Validator decorator removed in the new major version",
    environment: { language: "python", runtime: { name: "python", version: "3.12" }, package_manager: "uv" },
    repo: { url: "https://github.com/acme/api", commit: COMMIT },
    check: { command: "pytest -q", kind: "test", held_files: [] },
    failure: "pydantic.errors.PydanticUserError: `@root_validator` is deprecated",
  });
  return new Store(dir);
}

test("finds a record from the same error on another machine", () => {
  const hits = new SearchIndex(library()).search("\u001b[31mError\u001b[0m [ERR_MODULE_NOT_FOUND]: Cannot find module '/srv/sam/x/lib/utils' imported from /srv/sam/x/lib/index.js:14:3");
  expect(hits[0]?.id).toBe("esm-extension");
  expect(hits[0]?.matched).toContain("failure");
});

test("finds by check command, repo and language", () => {
  const index = new SearchIndex(library());
  expect(index.search("npm run check")[0]?.id).toBe("lint-default-project");
  expect(index.search("acme/api")[0]?.id).toBe("pydantic-validator");
  expect(index.search("python")[0]?.id).toBe("pydantic-validator");
});

test("filters by language and repo", () => {
  const index = new SearchIndex(library());
  expect(index.search("error", {})).toEqual([]);
  expect(index.search("default project", { language: "python" })).toEqual([]);
  expect(index.search("default project", { repo: "acme/tools" })).toHaveLength(1);
});

test("an unrelated long error returns nothing rather than a weak guess", () => {
  const hits = new SearchIndex(library()).search(
    "java.lang.NullPointerException: Cannot invoke String.length() because value is null at com.shop.checkout.Basket.total(Basket.java:41) at com.shop.checkout.Main.main(Main.java:9)",
  );
  expect(hits).toEqual([]);
});

test("records that arrive later become searchable", () => {
  const store = library();
  const index = new SearchIndex(store);
  expect(index.search("tokio runtime")).toEqual([]);
  writeRecord(store.dir, { id: "late", title: "Tokio runtime dropped early", created_at: daysAgo(0) });
  store.refresh(true);
  expect(index.search("tokio runtime")[0]?.id).toBe("late");
});

test("normalising drops what differs between machines and keeps error codes", () => {
  const clean = normaliseError("/home/a/src/x.ts(12,5): error TS2322: Type 'string' at 0xdeadbeef in 341ms");
  expect(clean).toContain("TS2322");
  expect(clean).not.toMatch(/home|12,5|deadbeef|341/);
  expect(terms("ERR_MODULE_NOT_FOUND")).toEqual(["err_module_not_found", "err", "module", "found"]);
});
