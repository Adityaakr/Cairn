# rou3 accepts a raw tab or line break inside a route pattern

A pattern with a tab, line feed or carriage return can never match a real URL. The upstream change makes it throw, and one test case that existed before is gone.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/_regexp-cases.ts test/bench/bundle.test.ts test/regexp-to-route.test.ts test/regexp.test.ts test/router.test.ts test/wpt.test.ts
```

It ends with:

```text
1001|   it("throws on a tab, LF or CR, which URLPattern drops", () => {
    1002|     for (const route of ["/a\tb", "/a/\n", "/a\r/:id", "/:x(a\tb)"]) {
    1003|       expect(() => addRoute(createRouter([]), "GET", route), JSON.stri…
       |                                                                                     ^
    1004|         `rou3: a tab, LF, CR (use %09, %0A, %0D) or U+FFFD-U+FFFF char…
    1005|       );

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/25]⎯

 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > routeToRegExp: "/a\tb" throws
 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > routeToRegExp: "/a\nb" throws
 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > routeToRegExp: "/a\rb" throws
 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > routeToRegExp: "/a/\n:id" throws
 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > routeToRegExp: "/:x(a\tb)" throws
 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > addRoute + findRoute: "/a\tb" throws
 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > addRoute + findRoute: "/a\nb" throws
 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > addRoute + findRoute: "/a\rb" throws
 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > addRoute + findRoute: "/a/\n:id" throws
 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > addRoute + findRoute: "/:x(a\tb)" throws
 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > addRoute + compileRouter: "/a\tb" throws
 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > addRoute + compileRouter: "/a\nb" throws
 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > addRoute + compileRouter: "/a\rb" throws
 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > addRoute + compileRouter: "/a/\n:id" throws
 FAIL  test/wpt.test.ts > wpt urlpattern compatibility: tab / LF / CR > addRoute + compileRouter: "/:x(a\tb)" throws
AssertionError: expected [Function] to throw an error

- Expected:
null

+ Received:
undefined

 ❯ test/wpt.test.ts:686:54
    684|     for (const [pattern] of TAB_NEWLINE_PATTERNS) {
    685|       it(`${strategy.name}: ${JSON.stringify(pattern)} throws`, () => {
    686|         expect(() => strategy.match(pattern, "/ab")).toThrow(/^rou3: a…
       |                                                      ^
    687|       });
    688|     }

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[4/25]⎯

 Test Files  4 failed | 1 passed (5)
      Tests  25 failed | 1752 passed | 107 skipped (1884)
Type Errors  no errors
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
