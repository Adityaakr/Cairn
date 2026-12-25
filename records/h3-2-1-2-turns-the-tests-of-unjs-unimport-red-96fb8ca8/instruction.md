# h3 2.1.2 turns the tests of unjs/unimport red

At this commit `npx vitest run` passes with h3 1.15.11, the version in the lockfile.

With h3 2.1.2 and nothing else asked for, it fails. Make it pass with h3 2.1.2 still installed.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run
```

It ends with:

```text
{
      "from": "h3",
-     "name": "appendCorsHeaders",
+     "name": "appendAcceptQuery",
    },
    {
      "from": "h3",
-     "name": "appendCorsPreflightHeaders",
+     "name": "appendCorsHeaders",
    },
    {
      "from": "h3",
-     "name": "appendHeader",
+     "name": "appendCorsPreflightHeaders",
    },
    {
      "from": "h3",
-     "name": "appendHeaders",
+     "name": "appendHeader",
    },
    {
      "from": "h3",
-     "name": "appendResponseHeader",
+     "name": "appendHeaders",
    },
  ]

 ❯ test/auto-extract.test.ts:24:7
     22|     expect(
     23|       result1.slice(0, 5),
     24|     ).toMatchInlineSnapshot(`
       |       ^
     25|       [
     26|         {

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

  Snapshots  1 failed
 Test Files  1 failed | 31 passed (32)
      Tests  1 failed | 441 passed (442)

  Transform  transforming modules took 2.15s · 30% of tracked time, re-done on every run
             persist transforms across runs with fsModuleCache: true
             on CI this only helps when the cache directory is persisted between runs
             learn more: https://vitest.dev/guide/improving-performance#caching-between-reruns
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
