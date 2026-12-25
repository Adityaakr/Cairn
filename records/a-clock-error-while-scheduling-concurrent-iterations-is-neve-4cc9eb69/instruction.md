# A clock error while scheduling concurrent iterations is never reported

In concurrent mode, tinybench catches errors from the task but not from the clock call that decides whether to start another one. If the clock throws, the error is not recorded on the task.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/concurrency.test.ts
```

It ends with:

```text
-   },
-   "state": "errored",
+   "state": "completed",
  }

 ❯ test/concurrency.test.ts:31:43
     29|     else await bench.run()
     30|
     31|     expect(bench.getTask('task')?.result).toMatchObject({
       |                                           ^
     32|       error,
     33|       state: 'errored',

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  test/concurrency.test.ts > reports a clock error while scheduling the next iteration (throws: true)
AssertionError: promise resolved "[ Task {} ]" instead of rejecting

- Expected:
Error {
  "message": "rejected promise",
}

+ Received:
[
  Task {
    Symbol(kEvents): Map {},
    Symbol(events.maxEventTargetListeners): 10,
    Symbol(events.maxEventTargetListenersWarned): false,
    Symbol(kHandlers): Map {},
  },
]

 ❯ test/concurrency.test.ts:28:42
     26|     })
     27|
     28|     if (throws) await expect(bench.run()).rejects.toBe(error)
       |                                          ^
     29|     else await bench.run()
     30|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯

 Test Files  1 failed (1)
      Tests  2 failed | 3 passed (5)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
