# P.select() treats an explicit undefined pattern as no pattern at all

`P.select(undefined)` and `P.select('name', undefined)` should match only `undefined`. The code checks `pattern === undefined` to see if a pattern was passed, so the explicit one is dropped and any value matches.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx jest tests/select-undefined.test.ts
```

It ends with:

```text
selecting an explicit undefined pattern
    ✕ restricts anonymous selections to undefined (4 ms)
    ✕ restricts named selections to undefined (1 ms)
    ✓ passes undefined to selection handlers
    ✓ keeps selections without a pattern unrestricted

  ● selecting an explicit undefined pattern › restricts anonymous selections to undefined

    expect(received).toBe(expected) // Object.is equality

    Expected: false
    Received: true

       5 |     const accepts = isMatching(P.select(undefined));
       6 |     expect(accepts(undefined)).toBe(true);
    >  7 |     expect(accepts(null)).toBe(false);
         |                           ^
       8 |     expect(accepts(0)).toBe(false);
       9 |     expect(accepts('value')).toBe(false);
      10 |   });

      at Object.<anonymous> (tests/select-undefined.test.ts:7:27)

  ● selecting an explicit undefined pattern › restricts named selections to undefined

    expect(received).toBe(expected) // Object.is equality

    Expected: false
    Received: true

      13 |     const accepts = isMatching(P.select('value', undefined));
      14 |     expect(accepts(undefined)).toBe(true);
    > 15 |     expect(accepts(null)).toBe(false);
         |                           ^
      16 |     expect(accepts(0)).toBe(false);
      17 |     expect(accepts('value')).toBe(false);
      18 |   });

      at Object.<anonymous> (tests/select-undefined.test.ts:15:27)

Test Suites: 1 failed, 1 total
Tests:       2 failed, 2 passed, 4 total
Snapshots:   0 total
Ran all test suites matching tests/select-undefined.test.ts.
Test results written to: ../out/report
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
