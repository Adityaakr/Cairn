# citty reads --flag=false as the string "false", which is truthy

Values written with an equals sign are kept as strings even when the argument is declared as a boolean, so `--flag=false` turns the flag on.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/args.test.ts test/parser.test.ts
```

It ends with:

```text
168|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[5/7]⎯

 FAIL  test/parser.test.ts > parseRawArgs > coerces --flag=false to boolean false for boolean args
AssertionError: expected 'false' to be false // Object.is equality

- Expected:
false

+ Received:
"false"

 ❯ test/parser.test.ts:172:25
    170|   it("coerces --flag=false to boolean false for boolean args", () => {
    171|     const result = parseRawArgs(["--flag=false"], { boolean: ["flag"] …
    172|     expect(result.flag).toBe(false);
       |                         ^
    173|     expect(typeof result.flag).toBe("boolean");
    174|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[6/7]⎯

 FAIL  test/parser.test.ts > parseRawArgs > coerces string arg without value to empty string (not boolean true)
AssertionError: expected true to be '' // Object.is equality

- Expected:
""

+ Received:
true

 ❯ test/parser.test.ts:178:28
    176|   it("coerces string arg without value to empty string (not boolean tr…
    177|     const result = parseRawArgs(["--nightly"], { string: ["nightly"] }…
    178|     expect(result.nightly).toBe("");
       |                            ^
    179|     expect(typeof result.nightly).toBe("string");
    180|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[7/7]⎯

 Test Files  2 failed (2)
      Tests  7 failed | 32 passed | 1 expected fail (40)
Type Errors  no errors
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
