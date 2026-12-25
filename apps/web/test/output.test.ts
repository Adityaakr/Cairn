import { expect, test } from "vitest";
import { foldPassing } from "@/lib/output";

test("runs of passing tests become a count, and nothing else changes", () => {
  const text = ["❯ a.test.ts (6 tests | 1 failed)", "   ✓ one 1ms", "   ✓ two 0ms", "   ✓ three 0ms", "   × four 3ms", "   ✓ five 0ms", "", "AssertionError: expected ✓ to be ×", ""].join("\n");
  expect(foldPassing(text).split("\n")).toEqual(["❯ a.test.ts (6 tests | 1 failed)", "   … 3 passing tests not shown", "   × four 3ms", "   ✓ five 0ms", "", "AssertionError: expected ✓ to be ×"]);
});

test("pytest lines fold too, and output without passes is untouched", () => {
  expect(foldPassing("t.py::a PASSED [ 10%]\nt.py::b PASSED [ 20%]\nt.py::c PASSED\nt.py::d FAILED")).toBe("… 3 passing tests not shown\nt.py::d FAILED");
  expect(foldPassing("E   assert 1 == 2\n1 failed, 3 passed")).toBe("E   assert 1 == 2\n1 failed, 3 passed");
});
