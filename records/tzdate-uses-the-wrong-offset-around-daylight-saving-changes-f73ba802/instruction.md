# tzDate() uses the wrong offset around daylight saving changes

The offset is looked up at the same clock time on the device, not at the target moment in the target zone. Dates near a clock change come out an hour off.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run src/__tests__/tzDate.spec.ts
```

It ends with:

```text
❯ src/__tests__/tzDate.spec.ts:49:63
     47|       "2024-10-27T01:30:00.000Z",
     48|     ]) {
     49|       expect(tzDate(input, "Europe/Amsterdam").toISOString()).toBe(
       |                                                               ^
     50|         "2024-10-26T19:30:00.000Z"
     51|       )

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[5/7]⎯

 FAIL  src/__tests__/tzDate.spec.ts > tzDate > keeps a zoneless wall time with fractional seconds
AssertionError: expected '2024-03-09T18:30:00.500Z' to be '2024-03-09T17:30:00.500Z' // Object.is equality

Expected: "2024-03-09T17:30:00.500Z"
Received: "2024-03-09T18:30:00.500Z"

 ❯ src/__tests__/tzDate.spec.ts:58:75
     56|   })
     57|   it("keeps a zoneless wall time with fractional seconds", () => {
     58|     expect(tzDate("2024-03-10T02:30:00.500", "Asia/Tokyo").toISOString…
       |                                                                           ^
     59|       "2024-03-09T17:30:00.500Z"
     60|     )

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[6/7]⎯

 FAIL  src/__tests__/tzDate.spec.ts > tzDate > uses the local time of a Date object
AssertionError: expected '2024-10-27T00:30:00.000Z' to be '2024-10-26T23:30:00.000Z' // Object.is equality

Expected: "2024-10-26T23:30:00.000Z"
Received: "2024-10-27T00:30:00.000Z"

 ❯ src/__tests__/tzDate.spec.ts:65:7
     63|     expect(
     64|       tzDate(new Date(2024, 9, 27, 1, 30), "Europe/Amsterdam").toISOSt…
     65|     ).toBe("2024-10-26T23:30:00.000Z")
       |       ^
     66|   })
     67| })

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[7/7]⎯

 Test Files  1 failed (1)
      Tests  7 failed | 1 passed (8)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
