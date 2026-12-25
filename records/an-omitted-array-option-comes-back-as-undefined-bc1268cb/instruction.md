# An omitted array option comes back as [undefined]

Options with an array type are transformed even when the user never passed them, so the parsed result holds a list with one `undefined` in it. The option should be absent.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run tests/index.test.ts
```

It ends with:

```text
✓ negated option 1ms
   ✓ double dashes 0ms
   ✓ default value for negated option 0ms
   ✓ negated option validation 0ms
   ✓ array types without transformFunction 0ms
   × array types are left absent when the option is omitted 3ms
   ✓ array types with transformFunction 0ms
   ✓ throw on unknown options 0ms
   ✓ throw on unused args 0ms
   ✓ --version in help message (2)
     ✓ sub command 112ms
     ✓ default command 116ms
   ✓ default commands (4)
     ✓ simple: empty call 161ms
     ✓ simple: name alias call 123ms
     ✓ inverted: empty call 114ms
     ✓ inverted: name alias call 104ms
   ✓ ignore prototype polluting option names 1ms
   ✓ dot-nested option names 0ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/index.test.ts > array types are left absent when the option is omitted
AssertionError: expected { '--': [], type: 'node', …(1) } to not have property "externals"

- Expected:
undefined

+ Received:
[
  undefined,
]

 ❯ tests/index.test.ts:149:24
    147|   // An unrelated option must not materialize the omitted array option
    148|   const { options: options2 } = cli.parse(`node bin --type node`.split…
    149|   expect(options2).not.toHaveProperty('externals')
       |                        ^
    150|
    151|   const { options: options3 } = cli.parse(

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  1 failed | 19 passed (20)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
