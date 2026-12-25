# defu copies inherited properties into the merged object

The merge walks the object with `for...in`, which also visits enumerable properties from the prototype. Only own properties should be merged.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/defu.test.ts
```

It ends with:

```text
✓ should avoid merging objects with custom constructor 0ms
     ✓ should assign date properly 0ms
     ✓ should correctly merge different object types 0ms
     ✓ should handle non object first param 0ms
     ✓ should handle non object second param 0ms
     ✓ multi defaults 0ms
     ✓ should not override Object prototype 0ms
     × should ignore inherited enumerable properties 3ms
     ✓ should ignore non-object arguments 0ms
     ✓ should merge types of more than two objects 0ms
     ✓ should allow partials within merge chain 0ms
     ✓ custom merger 0ms
     ✓ defuFn() 0ms
     ✓ defuArrayFn() 0ms
     ✓ custom merger with namespace 0ms
     ✓ works with asterisk-import 0ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  test/defu.test.ts > defu > should ignore inherited enumerable properties
AssertionError: expected { nested: { pollutedEnum: 123 }, …(1) } to deeply equal { nested: {} }

- Expected
+ Received

  {
-   "nested": {},
+   "nested": {
+     "pollutedEnum": 123,
+   },
+   "pollutedEnum": 123,
  }

 ❯ test/defu.test.ts:130:22
    128|       const result = defu({ nested: {} }, { nested: {} });
    129|
    130|       expect(result).toEqual({ nested: {} });
       |                      ^
    131|       expect(Object.keys(result)).toEqual(["nested"]);
    132|       expect(Object.keys(result.nested)).toEqual([]);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  1 failed | 20 passed (21)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
