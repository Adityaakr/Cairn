# confbox ignores indent: 0 when it writes a parsed config back

`0` and an empty string are valid ways to ask for compact output. The option is read with `||`, so both fall back to the indentation of the original file.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/index.test.ts
```

It ends with:

```text
- {"a":1,"b":{"c":2}}
+ {
+     "a": 1,
+     "b": {
+         "c": 2
+     }
+ }

 ❯ test/index.test.ts:159:58
    157|       for (const indent of [0, ""] as const) {
    158|         it(`${format} honors indent: ${JSON.stringify(indent)} on a pa…
    159|           expect(stringify(parse(indented), { indent })).toBe(minified…
       |                                                          ^
    160|         });
    161|       }

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/6]⎯

 FAIL  test/index.test.ts > confbox > indent > json5 honors indent: 0 on a parsed value
 FAIL  test/index.test.ts > confbox > indent > json5 honors indent: "" on a parsed value
AssertionError: expected '{\n    a: 1,\n    b: {\n        c: 2,…' to be '{a:1,b:{c:2}}' // Object.is equality

- Expected
+ Received

- {a:1,b:{c:2}}
+ {
+     a: 1,
+     b: {
+         c: 2,
+     },
+ }

 ❯ test/index.test.ts:159:58
    157|       for (const indent of [0, ""] as const) {
    158|         it(`${format} honors indent: ${JSON.stringify(indent)} on a pa…
    159|           expect(stringify(parse(indented), { indent })).toBe(minified…
       |                                                          ^
    160|         });
    161|       }

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/6]⎯

 Test Files  1 failed (1)
      Tests  6 failed | 34 passed | 1 skipped (41)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
