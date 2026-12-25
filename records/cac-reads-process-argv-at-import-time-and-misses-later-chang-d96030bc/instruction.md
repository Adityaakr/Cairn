# cac reads process.argv at import time and misses later changes

A script runner may load cac first and set `process.argv` for the script afterwards. The arguments are captured on import, so cac parses the old ones.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run tests/index.test.ts
```

It ends with:

```text
✓ array types without transformFunction 1ms
   ✓ array types are left absent when the option is omitted 2ms
   ✓ array types with transformFunction 0ms
   ✓ throw on unknown options 1ms
   ✓ throw on unused args 0ms
   ✓ --version in help message (2)
     ✓ sub command 218ms
     ✓ default command 96ms
   ✓ default commands (4)
     ✓ simple: empty call 91ms
     ✓ simple: name alias call 102ms
     ✓ inverted: empty call 145ms
     ✓ inverted: name alias call 104ms
   ✓ ignore prototype polluting option names 0ms
   ✓ dot-nested option names 0ms
   × reads process.argv when called, not when imported 6ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/index.test.ts > reads process.argv when called, not when imported
AssertionError: expected [ …(2) ] to deeply equal [ 'node', 'cli.js', 'hello' ]

- Expected
+ Received

  [
-   "node",
-   "cli.js",
-   "hello",
+   "~/.nvm/versions/node/v22.23.2/bin/node",
+   "/app/node_modules/.pnpm/vitest@5.0.3_@types+node@26.6.5_@vitest+coverage-v8@5.0.3_vite@8.3.4_@types+node@26.6.5_jiti@2.7.0_yaml@2.9.1_/node_modules/vitest/dist/workers/forks.js",
  ]

 ❯ tests/index.test.ts:273:23
    271|   cli.command('hello')
    272|   const parsed = cli.parse(undefined, { run: false })
    273|   expect(cli.rawArgs).toEqual(['node', 'cli.js', 'hello'])
       |                       ^
    274|   expect(cli.matchedCommandName).toBe('hello')
    275|   expect(parsed.args).toEqual([])

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  1 failed | 20 passed (21)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
