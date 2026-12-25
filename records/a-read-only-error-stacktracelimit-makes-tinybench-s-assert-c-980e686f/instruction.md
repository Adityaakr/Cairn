# A read-only Error.stackTraceLimit makes tinybench's assert crash

The assert helper changes `Error.stackTraceLimit` and calls `Error.captureStackTrace` without checking either. In a locked-down runtime that throws a different error than the one the user should see.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/utils-assert.test.ts
```

It ends with:

```text
❯ test/utils-assert.test.ts:386:49
    384|   },
    385| ])('assert - works in an isolated process with $name', ({ message, set…
    386|   expect(runAssertInSubprocess(setup, message)).toBe(message)
       |                                                 ^
    387| })
    388|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[5/7]⎯

 FAIL  test/utils-assert.test.ts > assert - works in an isolated process with frozen Error with undefined stackTraceL…
AssertionError: expected 'Cannot assign to read only property \…' to be 'frozen undefined limit' // Object.is equality

Expected: "frozen undefined limit"
Received: "Cannot assign to read only property 'stackTraceLimit' of function 'function Error() { [native code] }'"

 ❯ test/utils-assert.test.ts:386:49
    384|   },
    385| ])('assert - works in an isolated process with $name', ({ message, set…
    386|   expect(runAssertInSubprocess(setup, message)).toBe(message)
       |                                                 ^
    387| })
    388|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[6/7]⎯

 FAIL  test/utils-assert.test.ts > assert - works in an isolated process with Error.captureStackTrace getter that thr…
AssertionError: expected 'getter throws' to be 'throwing captureStackTrace getter' // Object.is equality

Expected: "throwing captureStackTrace getter"
Received: "getter throws"

 ❯ test/utils-assert.test.ts:386:49
    384|   },
    385| ])('assert - works in an isolated process with $name', ({ message, set…
    386|   expect(runAssertInSubprocess(setup, message)).toBe(message)
       |                                                 ^
    387| })
    388|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[7/7]⎯

 Test Files  1 failed (1)
      Tests  7 failed | 9 passed (16)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
