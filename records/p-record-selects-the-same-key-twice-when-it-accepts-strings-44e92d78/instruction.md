# P.record selects the same key twice when it accepts strings and numbers

A numeric-looking key is tested both as text and as a number. If the pattern accepts both, the selection runs twice and the key appears two times.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx jest tests/record.test.ts
```

It ends with:

```text
- Expected  - 0
    + Received  + 1

      Array [
    +   1,
        "1",
      ]

      589 |       .with(P.record(P.select('keys'), P.number), ({ keys }) => keys)
      590 |       .otherwise(() => []);
    > 591 |     expect(result).toEqual(['1']);
          |                    ^
      592 |   });
      593 | });
      594 |

      at Object.<anonymous> (tests/record.test.ts:591:20)

  ● selects a single key per entry with a string-or-number key pattern

    expect(received).toEqual(expected) // deep equality

    - Expected  - 0
    + Received  + 1

      Array [
    +   1,
        "1",
        "name",
      ]

      607 |     )
      608 |     .otherwise(() => []);
    > 609 |   expect(result).toEqual(['1', 'name']);
          |                  ^
      610 | });
      611 |

      at Object.<anonymous> (tests/record.test.ts:609:18)

Test Suites: 1 failed, 1 total
Tests:       2 failed, 31 passed, 33 total
Snapshots:   0 total
Ran all test suites matching tests/record.test.ts.
Test results written to: ../out/report
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
