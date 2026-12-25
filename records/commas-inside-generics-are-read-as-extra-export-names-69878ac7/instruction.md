# Commas inside generics are read as extra export names

`findExports` splits `export const a = new Map<string, number>()` at the comma, because it does not track angle brackets in a value. Part of the generic then shows up as an exported name.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/exports.test.ts
```

It ends with:

```text
FAIL  test/exports.test.ts > findExports > export const m = Map2<string, number>()
AssertionError: expected [ 'm', 'number' ] to deeply equal [ 'm' ]

- Expected
+ Received

  [
    "m",
+   "number",
  ]

 ❯ test/exports.test.ts:203:29
    201|       }
    202|       if (test.names) {
    203|         expect(match.names).toEqual(test.names);
       |                             ^
    204|       }
    205|       if (test.specifier) {

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[5/6]⎯

 FAIL  test/exports.test.ts > findExports > export const a: Map<(x: string) => void, string> = new Map(), b = 1
AssertionError: expected [ 'a', 'string', 'b' ] to deeply equal [ 'a', 'b' ]

- Expected
+ Received

  [
    "a",
+   "string",
    "b",
  ]

 ❯ test/exports.test.ts:203:29
    201|       }
    202|       if (test.names) {
    203|         expect(match.names).toEqual(test.names);
       |                             ^
    204|       }
    205|       if (test.specifier) {

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[6/6]⎯

 Test Files  1 failed (1)
      Tests  6 failed | 54 passed (60)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
