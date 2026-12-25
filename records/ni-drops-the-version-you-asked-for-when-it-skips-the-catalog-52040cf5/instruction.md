# ni drops the version you asked for when it skips the catalog

In `existing` mode, packages that are not in the catalog are passed on by name only, so the version or tag typed by the user is lost.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/programmatic/catalog.spec.ts
```

It ends with:

```text
395|     expect(result!.args).toContain('lodash')
       |                          ^
    396|     expect(result!.args).not.toContain('react')
    397|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/4]⎯

 FAIL  test/programmatic/catalog.spec.ts > catalog handler - existing-only mode > respects -D for cataloged packages while skipping new ones
AssertionError: expected [ 'add', …(2) ] to include 'lodash'
 ❯ test/programmatic/catalog.spec.ts:435:26
    433|
    434|     expect(result).toBeDefined()
    435|     expect(result!.args).toContain('lodash')
       |                          ^
    436|     expect(result!.args).toContain('-D')
    437|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/4]⎯

 FAIL  test/programmatic/catalog.spec.ts > catalog handler - existing-only mode > bun: new package is not added to the default catalog
AssertionError: expected [ 'add', …(1) ] to include 'lodash'
 ❯ test/programmatic/catalog.spec.ts:454:26
    452|     expect(result).toBeDefined()
    453|     expect(result!.command).toBe('bun')
    454|     expect(result!.args).toContain('lodash')
       |                          ^
    455|
    456|     const rootPkg = readJson(path.join(cwd, 'package.json'))

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/4]⎯

 FAIL  test/programmatic/catalog.spec.ts > catalog handler - existing-only mode > preserves version specifier for skipped packages
AssertionError: expected [ 'add', …(1) ] to include 'lodash@4.17.21'
 ❯ test/programmatic/catalog.spec.ts:471:26
    469|
    470|     expect(result).toBeDefined()
    471|     expect(result!.args).toContain('lodash@4.17.21')
       |                          ^
    472|   })
    473| })

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[4/4]⎯

 Test Files  1 failed (1)
      Tests  4 failed | 35 passed (39)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
