# Replacing the value of a shorthand property prints the wrong code in magicast

In `{ foo }` the key and the value share one place in the source. Setting a new value keeps the property marked as shorthand, so the new value is printed where the key should be.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/object.test.ts
```

It ends with:

```text
RUN  v5.0.0 /app

 ❯ |src| test/object.test.ts (16 tests | 1 failed) 147ms
   ❯ object (16)
     ✓ object property 66ms
     ✓ recursively create objects 9ms
     ✓ recursively merge objects 8ms
     ✓ object keys camelCase style 11ms
     ✓ object keys kebab-case style 6ms
     ✓ reads back quoted keys of an assigned object 1ms
     ✓ deep merges into quoted keys added by a previous merge 2ms
     ✓ binary expressions inside functions and arrow functions inside object array 17ms
     ✓ object property with RegExp 4ms
     ✓ object property with null literal 1ms
     ✓ proxified array should be an array 3ms
     ✓ object destructuring 2ms
     ✓ object introspection with Object.keys and in operator 1ms
     × expands a shorthand property when its value is replaced 4ms
     ✓ preserves inner comment when adding a property to an empty object 8ms
     ✓ preserves inner line comment when adding a property to an empty object 3ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  |src| test/object.test.ts > object > expands a shorthand property when its value is replaced
AssertionError: expected 'export default defineConfig({ ["@nuxt…' to be 'export default defineConfig({ modules…' // Object.is equality

Expected: "export default defineConfig({ modules: ["@nuxt/ui"], ssr: true })"
Received: "export default defineConfig({ ["@nuxt/ui"], ssr: true })"

 ❯ test/object.test.ts:410:36
    408|     mod.exports.default.$args[0].modules = ["@nuxt/ui"];
    409|
    410|     expect(generateCode(mod).code).toBe(
       |                                    ^
    411|       `export default defineConfig({ modules: ["@nuxt/ui"], ssr: true …
    412|     );

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  1 failed | 15 passed (16)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
