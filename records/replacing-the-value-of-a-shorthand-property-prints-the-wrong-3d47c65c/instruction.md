# Replacing the value of a shorthand property prints the wrong code in magicast

In `{ foo }` the key and the value share one place in the source. Setting a new value keeps the property marked as shorthand, so the new value is printed where the key should be.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/object.test.ts
```

It ends with:

```text
RUN  v5.0.0 /app

 ❯ |src| test/object.test.ts (16 tests | 1 failed) 65ms
   ❯ object (16)
     ✓ object property 33ms
     ✓ recursively create objects 3ms
     ✓ recursively merge objects 5ms
     ✓ object keys camelCase style 4ms
     ✓ object keys kebab-case style 3ms
     ✓ reads back quoted keys of an assigned object 1ms
     ✓ deep merges into quoted keys added by a previous merge 2ms
     ✓ binary expressions inside functions and arrow functions inside object array 7ms
     ✓ object property with RegExp 2ms
     ✓ object property with null literal 1ms
     ✓ proxified array should be an array 1ms
     ✓ object destructuring 0ms
     ✓ object introspection with Object.keys and in operator 0ms
     × expands a shorthand property when its value is replaced 1ms
     ✓ preserves inner comment when adding a property to an empty object 2ms
     ✓ preserves inner line comment when adding a property to an empty object 1ms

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
