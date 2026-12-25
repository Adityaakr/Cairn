# defu lets a __proto__ key in the defaults change the result's prototype

`Object.assign({}, defaults)` runs the `__proto__` setter, so defaults parsed from JSON can replace the prototype of the merged object.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/defu.test.ts
```

It ends with:

```text
❯ test/defu.test.ts (20 tests | 1 failed) 11ms
     ✓ should copy only missing properties defaults 2ms
     ✓ should fill in values that are null 1ms
     ✓ should copy nested values 0ms
     ✓ should concat array values by default 0ms
     ✓ should correctly type differing array values 0ms
     ✓ should avoid merging objects with custom constructor 0ms
     ✓ should assign date properly 0ms
     ✓ should correctly merge different object types 0ms
     ✓ should handle non object first param 1ms
     ✓ should handle non object second param 0ms
     ✓ multi defaults 0ms
     × should not override Object prototype 3ms
     ✓ should ignore non-object arguments 0ms
     ✓ should merge types of more than two objects 0ms
     ✓ should allow partials within merge chain 0ms
     ✓ custom merger 0ms
     ✓ defuFn() 0ms
     ✓ defuArrayFn() 0ms
     ✓ custom merger with namespace 0ms
     ✓ works with asterisk-import 0ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  test/defu.test.ts > defu > should not override Object prototype
AssertionError: expected true to be false // Object.is equality

- Expected
+ Received

- false
+ true

 ❯ test/defu.test.ts:113:28
    111|     const result = defu(malicious, { isAdmin: false });
    112|
    113|     expect(result.isAdmin).toBe(false);
       |                            ^
    114|
    115|     // @ts-ignore

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  1 failed | 19 passed (20)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
