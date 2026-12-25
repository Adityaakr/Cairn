# typescript 7.1.2 turns the tests of unjs/unimport red

At this commit `npx vitest run` passes with typescript 6.0.3, the version in the lockfile.

With typescript 7.1.2 and nothing else asked for, it fails. Make it pass with typescript 7.1.2 still installed.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run
```

It ends with:

```text
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 3 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  test/default-class.test.ts > export default class > emits declarations a strict consumer can type-check
TypeError: Cannot read properties of undefined (reading 'ESNext')
 ❯ test/default-class.test.ts:78:31
     76|         skipLibCheck: true,
     77|         noEmit: true,
     78|         module: ts.ModuleKind.ESNext,
       |                               ^
     79|         moduleResolution: ts.ModuleResolutionKind.Bundler,
     80|         target: ts.ScriptTarget.ESNext,

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/3]⎯

 FAIL  test/dts.test.ts > should re-export namespace exports so they can be used in type positions
TypeError: Cannot read properties of undefined (reading 'ESNext')
 ❯ test/dts.test.ts:282:31
    280|         skipLibCheck: true,
    281|         noEmit: true,
    282|         module: ts.ModuleKind.ESNext,
       |                               ^
    283|         moduleResolution: ts.ModuleResolutionKind.Bundler,
    284|         target: ts.ScriptTarget.ESNext,

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/3]⎯

 FAIL  test/dts.test.ts > should produce no diagnostics when typechecked with skipLibCheck disabled
TypeError: Cannot read properties of undefined (reading 'ESNext')
 ❯ test/dts.test.ts:316:29
    314|     skipLibCheck: false,
    315|     strict: true,
    316|     target: ts.ScriptTarget.ESNext,
       |                             ^
    317|     module: ts.ModuleKind.ESNext,
    318|     moduleResolution: ts.ModuleResolutionKind.Bundler,

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/3]⎯

 Test Files  2 failed | 30 passed (32)
      Tests  3 failed | 439 passed (442)

  Transform  transforming modules took 2.12s · 33% of tracked time, re-done on every run
             persist transforms across runs with fsModuleCache: true
             on CI this only helps when the cache directory is persisted between runs
             learn more: https://vitest.dev/guide/improving-performance#caching-between-reruns
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
