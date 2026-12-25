# diff() prints 0, null and false as if they were objects

The check for primitive values starts with `obj &&`, so `0`, an empty string, `false` and `null` are treated as objects.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/utils.test.ts
```

It ends with:

```text
RUN  v4.1.10 /app

 ❯ test/utils.test.ts (8 tests | 1 failed) 7ms
     ✓ {"foo":"bar"} equals to {"foo":"bar"} 1ms
     ✓ {"foo":"bar"} not equals to {"foo":"baz"} 0ms
     ✓ {"a":1,"b":2} equals to {"b":2,"a":1} 0ms
     ✓ 123 equals to 123 0ms
     ✓ 123 not equals to 456 0ms
     ✓ [1,2] not equals to [2,1] 0ms
     ✓ simple 3ms
     × formats falsy primitive changes 2ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  test/utils.test.ts > diff > formats falsy primitive changes
Error: Snapshot `diff > formats falsy primitive changes 1` mismatched

- Expected
+ Received

  [
-   "Changed `` from `true` to `false`",
+   "Changed `` from `true` to `{}`",
  ]

 ❯ test/utils.test.ts:53:31
     51|
     52|   it("formats falsy primitive changes", () => {
     53|     expect(diff(true, false)).toMatchInlineSnapshot(`
       |                               ^
     54|       [
     55|         "Changed \`\` from \`true\` to \`false\`",

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

  Snapshots  1 failed
 Test Files  1 failed (1)
      Tests  1 failed | 7 passed (8)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
