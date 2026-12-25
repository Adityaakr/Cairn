# Nesting a value in a flat YAML document fails to stringify in confbox

A flat document has no indentation to detect, so confbox passes an indent of 0 to the YAML writer. That writer needs at least one space as soon as a value is nested.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/index.test.ts
```

It ends with:

```text
- a
  - b
- - c:
+ -
+ c:
-     - 1
+ - 1

 ❯ test/index.test.ts:71:19
     69|       arr.push({ c: [1] });
     70|       const str = confbox.stringifyYAML(arr);
     71|       expect(str).toBe("- a\n- b\n- c:\n    - 1\n");
       |                   ^
     72|       expect(confbox.parseYAML(str)).toEqual(["a", "b", { c: [1] }]);
     73|     });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/3]⎯

 FAIL  test/index.test.ts > confbox > yaml > stringify with an explicit zero indent
AssertionError: expected { a: 1, b: null, c: 1, …(1) } to deeply equal { a: 1, b: { c: 1 } }

- Expected
+ Received

  {
    "a": 1,
-   "b": {
+   "b": null,
    "c": 1,
-   },
  }

 ❯ test/index.test.ts:79:38
     77|       obj.b = { c: 1 };
     78|       const str = confbox.stringifyYAML(obj, { indent: 0 });
     79|       expect(confbox.parseYAML(str)).toEqual({ a: 1, b: { c: 1 } });
       |                                      ^
     80|     });
     81|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/3]⎯

 Test Files  1 failed (1)
      Tests  3 failed | 28 passed | 1 skipped (32)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
