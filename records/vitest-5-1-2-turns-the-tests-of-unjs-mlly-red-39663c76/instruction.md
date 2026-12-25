# vitest 5.1.2 turns the tests of unjs/mlly red

At this commit `npx vitest run` passes with vitest 4.1.6, the version in the lockfile.

With vitest 5.1.2 and nothing else asked for, it fails. Make it pass with vitest 5.1.2 still installed.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run
```

It ends with:

```text
RUN  v5.1.2 /app

 ❯ test/resolve.test.ts (0 test)
 ✓ test/interop.test.ts (13 tests) 3ms
 ✓ test/imports.test.ts (36 tests) 13ms
 ✓ test/utils.test.ts (33 tests) 25ms
 ✓ test/syntax.test.ts (41 tests) 30ms
 ✓ test/exports.test.ts (60 tests) 41ms

⎯⎯⎯⎯⎯⎯ Failed Suites 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  test/resolve.test.ts [ test/resolve.test.ts ]
Error: 2 calls in "test/resolve.test.ts" were defined outside of the module's top level scope:

- vi.hoisted() at test/resolve.test.ts:88:3
- vi.mock("import-meta-resolve") at test/resolve.test.ts:104:5

Although they appear nested, they will be hoisted and executed before anything in this file. Move them to the top level to reflect their actual execution order.
See: https://vitest.dev/guide/mocking/modules#how-it-works
  Plugin: vitest:mocks
  File: /app/test/resolve.test.ts
 ❯ EnvironmentPluginContainer.transform node_modules/.pnpm/vite@8.0.1_@types+node@25.8.0_jiti@2.7.0/node_modules/vite/dist/node/chunks/node.js:30023:51
 ❯ loadAndTransform node_modules/.pnpm/vite@8.0.1_@types+node@25.8.0_jiti@2.7.0/node_modules/vite/dist/node/chunks/node.js:24152:26

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed | 5 passed (6)
      Tests  183 passed (183)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
