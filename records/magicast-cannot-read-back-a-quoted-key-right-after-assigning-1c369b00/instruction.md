# magicast cannot read back a quoted key right after assigning an object

Keys that are not valid identifiers are created as generic literals, but the reader only knows string literals. A key such as `'foo-bar'` is written and then looks as if it is missing.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/object.test.ts
```

It ends with:

```text
undefined

 ❯ test/object.test.ts:257:24
    255|     const alias = mod.exports.default.alias;
    256|
    257|     expect(alias["@"]).toBe("./src");
       |                        ^
    258|     expect(Object.keys(alias)).toEqual(["@"]);
    259|     expect("@" in alias).toBe(true);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  |src| test/object.test.ts > object > deep merges into quoted keys added by a previous merge
Error: Snapshot `object > deep merges into quoted keys added by a previous merge 1` mismatched

- Expected
+ Received

  "export default {
    server: {
      proxy: {
        "/api": {
          target: "http://localhost:3000",
+       },
+
+       "/api": {
          changeOrigin: true,
        },
      },
    },
  };"

 ❯ test/object.test.ts:285:33
    283|     });
    284|
    285|     expect(await generate(mod)).toMatchInlineSnapshot(`
       |                                 ^
    286|       "export default {
    287|         server: {

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯

  Snapshots  1 failed
 Test Files  1 failed (1)
      Tests  2 failed | 13 passed (15)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
