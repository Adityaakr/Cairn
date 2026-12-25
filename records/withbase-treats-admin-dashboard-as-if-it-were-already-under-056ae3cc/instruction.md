# withBase treats /admin-dashboard as if it were already under /admin

The check only looks at whether the path starts with the base. `/admin-dashboard` starts with `/admin`, so the base is not added, and `withoutBase` cuts the path in the middle of a word.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/base.test.ts
```

It ends with:

```text
✓ "https://test.com"-"/base/" 0ms
     ✓ "https://test.com"-"/" 0ms
     × "/admin-dashboard"-"/admin/" 0ms
     ✓ "/admin/admin-dashboard"-"/admin/" 0ms
     × "/admin-dashboard"-"/admin" 0ms
     ✓ "/admin/dashboard"-"/admin/" 0ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 4 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  test/base.test.ts > withBase > "/admin/" + "/admin-dashboard"
 FAIL  test/base.test.ts > withBase > "/admin" + "/admin-dashboard"
AssertionError: expected '/admin-dashboard' to be '/admin/admin-dashboard' // Object.is equality

Expected: "/admin/admin-dashboard"
Received: "/admin-dashboard"

 ❯ test/base.test.ts:36:41
     34|   for (const t of tests) {
     35|     test(JSON.stringify(t.base) + " + " + JSON.stringify(t.input), () …
     36|       expect(withBase(t.input, t.base)).toBe(t.out);
       |                                         ^
     37|     });
     38|   }

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/4]⎯

 FAIL  test/base.test.ts > withoutBase > "/admin-dashboard"-"/admin/"
 FAIL  test/base.test.ts > withoutBase > "/admin-dashboard"-"/admin"
AssertionError: expected '/-dashboard' to be '/admin-dashboard' // Object.is equality

Expected: "/admin-dashboard"
Received: "/-dashboard"

 ❯ test/base.test.ts:69:44
     67|   for (const t of tests) {
     68|     test(JSON.stringify(t.input) + "-" + JSON.stringify(t.base), () =>…
     69|       expect(withoutBase(t.input, t.base)).toBe(t.out);
       |                                            ^
     70|     });
     71|   }

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/4]⎯

 Test Files  1 failed (1)
      Tests  4 failed | 28 passed (32)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
