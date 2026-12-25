# parse() cannot read month names that format() just wrote

Some locales use a different month name inside a full date, such as `января` in Russian. `format()` writes that form, `parse()` looks for the other one, and an unknown month name is ignored instead of being refused.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run src/__tests__/parse.spec.ts
```

It ends with:

```text
+ 2026-12-09T05:00:00.000Z

 ❯ src/__tests__/parse.spec.ts:119:48
    117|     const d = new Date(2026, 0, 9)
    118|     const str = format(d, { date: "long" }, "ko")
    119|     expect(parse(str, { date: "long" }, "ko")).toEqual(d)
       |                                                ^
    120|   })
    121|   it("parses an upper-case month name", () => {

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/4]⎯

 FAIL  src/__tests__/parse.spec.ts > parse > parses an upper-case month name
AssertionError: expected 2024-12-06T05:00:00.000Z to deeply equal 2024-01-06T05:00:00.000Z

- Expected
+ Received

- 2024-01-06T05:00:00.000Z
+ 2024-12-06T05:00:00.000Z

 ❯ src/__tests__/parse.spec.ts:122:60
    120|   })
    121|   it("parses an upper-case month name", () => {
    122|     expect(parse("JANUARY 6, 2024", "MMMM D, YYYY", "en")).toEqual(
       |                                                            ^
    123|       new Date(2024, 0, 6)
    124|     )

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/4]⎯

 FAIL  src/__tests__/parse.spec.ts > parse > throws on an unknown month name
AssertionError: expected [Function] to throw an error
 ❯ src/__tests__/parse.spec.ts:127:60
    125|   })
    126|   it("throws on an unknown month name", () => {
    127|     expect(() => parse("9 Foo 2026", "D MMMM YYYY", "en")).toThrow()
       |                                                            ^
    128|   })
    129|   it("can parse 4pm August 15, 99", () => {

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[4/4]⎯

 Test Files  1 failed (1)
      Tests  4 failed | 40 passed (44)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
