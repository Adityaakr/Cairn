import assert from "node:assert/strict";
import { test } from "node:test";
import { isBreaking, pythonDirect, uvPins } from "../release-checker/versions.ts";

test("a new major, or a new minor below 1.0, counts as breaking", () => {
  assert.equal(isBreaking("4.1.10", "5.0.1"), true);
  assert.equal(isBreaking("0.23.7", "0.24.0"), true);
  assert.equal(isBreaking("4.1.10", "4.2.0"), false);
  assert.equal(isBreaking("0.23.7", "0.23.9"), false);
  assert.equal(isBreaking("5.0.0", "4.9.0"), false);
  assert.equal(isBreaking("5.0.0", "6.0.0-beta.1"), false);
  assert.equal(isBreaking("25.3", "26.0"), true);
});

test("reads pins and direct names from a uv project", () => {
  assert.deepEqual([...uvPins('[[package]]\nname = "attrs"\nversion = "25.3.0"\n')], [["attrs", "25.3.0"]]);
  assert.deepEqual(pythonDirect('dependencies = [\n    "typing_extensions>=4",\n  "pytest"\n]\n'), ["typing-extensions", "pytest"]);
});
