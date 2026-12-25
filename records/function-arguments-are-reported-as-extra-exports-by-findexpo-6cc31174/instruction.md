# Function arguments are reported as extra exports by findExports

For `export const foo = fn('a', bar)`, the text after `foo` is split at every comma, so arguments inside the call are listed as exported names.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/exports.test.ts
```

It ends with:

```text
AssertionError: expected [ 'foo', 'Handler', 'boolean' ] to deeply equal [ 'foo' ]

- Expected
+ Received

  [
    "foo",
+   "Handler",
+   "boolean",
  ]

 ❯ test/exports.test.ts:162:29
    160|       }
    161|       if (test.names) {
    162|         expect(match.names).toEqual(test.names);
       |                             ^
    163|       }
    164|       if (test.specifier) {

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[4/6]⎯

 FAIL  test/exports.test.ts > findExports > export const foo: Handler<string, number> = () => {}, bar = 1
AssertionError: expected [ 'foo', 'number', 'bar' ] to deeply equal [ 'foo', 'bar' ]

- Expected
+ Received

  [
    "foo",
+   "number",
    "bar",
  ]

 ❯ test/exports.test.ts:162:29
    160|       }
    161|       if (test.names) {
    162|         expect(match.names).toEqual(test.names);
       |                             ^
    163|       }
    164|       if (test.specifier) {

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[5/6]⎯

 Test Files  1 failed (1)
      Tests  6 failed | 45 passed (51)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
