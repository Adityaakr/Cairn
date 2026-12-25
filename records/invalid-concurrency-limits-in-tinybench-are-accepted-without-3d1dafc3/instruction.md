# Invalid concurrency limits in tinybench are accepted without an error

A threshold of `-1`, `0` or `0.5` makes no sense as a number of parallel runs, but it is normalised and used. It should be refused with a message that names the option.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/concurrency-iteration-limit.test.ts test/with-concurrency.test.ts
```

It ends with:

```text
455| })
    456|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[9/11]⎯

 FAIL  test/with-concurrency.test.ts > already-aborted signal resolves empty despite invalid options
AssertionError: promise rejected "Error: timestamp provider read after abort" instead of resolving
 ❯ test/with-concurrency.test.ts:473:4
    471|       },
    472|     })
    473|   ).resolves.toEqual([])
       |    ^
    474| })
    475|

Caused by: Error: timestamp provider read after abort
 ❯ get fn test/with-concurrency.test.ts:469:17
 ❯ withConcurrency src/concurrency.ts:70:41
 ❯ test/with-concurrency.test.ts:461:5

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[10/11]⎯

 FAIL  test/with-concurrency.test.ts > uses the public iterations name in diagnostics
AssertionError: promise resolved "[]" instead of rejecting

- Expected:
Error {
  "message": "rejected promise",
}

+ Received:
[]

 ❯ test/with-concurrency.test.ts:484:4
    482|       limit: 2,
    483|     })
    484|   ).rejects.toThrow(/`warmupIterations`.*non-negative safe integer/)
       |    ^
    485| })
    486|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[11/11]⎯

 Test Files  2 failed (2)
      Tests  20 failed | 39 passed (59)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
