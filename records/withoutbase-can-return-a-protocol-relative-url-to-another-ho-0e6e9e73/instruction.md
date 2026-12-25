# withoutBase() can return a protocol-relative URL to another host

Removing the base `/legacy` from `/legacy//evil.com` leaves `//evil.com`, which a browser reads as another site. The leading slashes should collapse into one.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/base.test.ts
```

It ends with:

```text
❯ test/base.test.ts:74:44
     72|   for (const t of tests) {
     73|     test(JSON.stringify(t.input) + "-" + JSON.stringify(t.base), () =>…
     74|       expect(withoutBase(t.input, t.base)).toBe(t.out);
       |                                            ^
     75|     });
     76|   }

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/4]⎯

 FAIL  test/base.test.ts > withoutBase > "/legacy///evil.com"-"/legacy"
AssertionError: expected '///evil.com' to be '/evil.com' // Object.is equality

Expected: "/evil.com"
Received: "///evil.com"

 ❯ test/base.test.ts:74:44
     72|   for (const t of tests) {
     73|     test(JSON.stringify(t.input) + "-" + JSON.stringify(t.base), () =>…
     74|       expect(withoutBase(t.input, t.base)).toBe(t.out);
       |                                            ^
     75|     });
     76|   }

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/4]⎯

 FAIL  test/base.test.ts > withoutBase > "/legacy//"-"/legacy"
AssertionError: expected '//' to be '/' // Object.is equality

Expected: "/"
Received: "//"

 ❯ test/base.test.ts:74:44
     72|   for (const t of tests) {
     73|     test(JSON.stringify(t.input) + "-" + JSON.stringify(t.base), () =>…
     74|       expect(withoutBase(t.input, t.base)).toBe(t.out);
       |                                            ^
     75|     });
     76|   }

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/4]⎯

 Test Files  1 failed (1)
      Tests  4 failed | 32 passed (36)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
