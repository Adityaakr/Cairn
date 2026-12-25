# @babel/parser 8.1.9 turns the tests of unjs/magicast red

At this commit `npx vitest run` passes with @babel/parser 7.29.21, the version in the lockfile.

With @babel/parser 8.1.9 and nothing else asked for, it fails. Make it pass with @babel/parser 8.1.9 still installed.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run
```

It ends with:

```text
❯ parse vendor/recast/lib/parser.ts:24:30
 ❯ parseModule src/code.ts:22:32
 ❯ test/helpers/vite.test.ts:164:17

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[93/95]⎯

 FAIL  |src| test/helpers/vite.test.ts > helpers > vite > handles default export from identifier (object with satisfies)
Error: "pipelineOperator" requires "proposal" option whose value must be one of: "fsharp", "hack".
 ❯ validatePlugins node_modules/.pnpm/@babel+parser@8.1.9/node_modules/@babel/parser/lib/index.js:14747:13
 ❯ getParser node_modules/.pnpm/@babel+parser@8.1.9/node_modules/@babel/parser/lib/index.js:14941:5
 ❯ Module.parse node_modules/.pnpm/@babel+parser@8.1.9/node_modules/@babel/parser/lib/index.js:14908:12
 ❯ Object.parse src/babel.ts:13:26
     11|   _babelParser = {
     12|     parse(source: string, options?: ParserOptions) {
     13|       return babelParser.parse(source, {
       |                          ^
     14|         ...babelOptions,
     15|         ...options,
 ❯ parse vendor/recast/lib/parser.ts:24:30
 ❯ parseModule src/code.ts:22:32
 ❯ test/helpers/vite.test.ts:198:17

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[94/95]⎯

 FAIL  |src| test/helpers/vite.test.ts > helpers > vite > handles default export from identifier (function with satisfies)
Error: "pipelineOperator" requires "proposal" option whose value must be one of: "fsharp", "hack".
 ❯ validatePlugins node_modules/.pnpm/@babel+parser@8.1.9/node_modules/@babel/parser/lib/index.js:14747:13
 ❯ getParser node_modules/.pnpm/@babel+parser@8.1.9/node_modules/@babel/parser/lib/index.js:14941:5
 ❯ Module.parse node_modules/.pnpm/@babel+parser@8.1.9/node_modules/@babel/parser/lib/index.js:14908:12
 ❯ Object.parse src/babel.ts:13:26
     11|   _babelParser = {
     12|     parse(source: string, options?: ParserOptions) {
     13|       return babelParser.parse(source, {
       |                          ^
     14|         ...babelOptions,
     15|         ...options,
 ❯ parse vendor/recast/lib/parser.ts:24:30
 ❯ parseModule src/code.ts:22:32
 ❯ test/helpers/vite.test.ts:234:17

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[95/95]⎯

  Snapshots  1 failed
 Test Files  18 failed (18)
      Tests  96 failed | 15 passed (111)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
