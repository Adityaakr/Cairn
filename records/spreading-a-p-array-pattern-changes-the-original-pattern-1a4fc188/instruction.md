# Spreading a P.array pattern changes the original pattern

Spreading an array pattern uses `Object.assign(pattern, ...)`, which edits the pattern itself. Using the same pattern again in a fixed position then matches differently.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx jest tests/variadic-pattern-reuse.test.ts
```

It ends with:

```text
FAIL tests/variadic-pattern-reuse.test.ts (5.021 s)
  reusing array patterns after spreading
    ✕ keeps an existing nested tuple pattern unchanged (4 ms)
    ✕ allows the same array pattern in fixed and variadic positions (1 ms)

  ● reusing array patterns after spreading › keeps an existing nested tuple pattern unchanged

    expect(received).toBe(expected) // Object.is equality

    Expected: true
    Received: false

       8 |     const spread = ['start', ...numbers] as const;
       9 |     expect(isMatching(spread)(['start', 1, 2])).toBe(true);
    > 10 |     expect(isMatching(nested)([[1, 2]])).toBe(true);
         |                                          ^
      11 |     expect(isMatching(nested)([1, 2])).toBe(false);
      12 |   });
      13 |

      at Object.<anonymous> (tests/variadic-pattern-reuse.test.ts:10:42)

  ● reusing array patterns after spreading › allows the same array pattern in fixed and variadic positions

    Pattern error: Using `...P.array(...)` several times in a single pattern is not allowed.

      67 |       if (variadicPatterns.length) {
      68 |         if (variadicPatterns.length > 1) {
    > 69 |           throw new Error(
         |                 ^
      70 |             `Pattern error: Using \`...P.array(...)\` several times in a single pattern is not allowed.`
      71 |           );
      72 |         }

      at matchPattern (src/internals/helpers.ts:69:17)
      at src/is-matching.ts:59:19
      at Object.<anonymous> (tests/variadic-pattern-reuse.test.ts:17:31)

Test Suites: 1 failed, 1 total
Tests:       2 failed, 2 total
Snapshots:   0 total
Ran all test suites matching tests/variadic-pattern-reuse.test.ts.
Test results written to: ../out/report
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
