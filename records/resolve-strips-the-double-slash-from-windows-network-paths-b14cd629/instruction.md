# resolve() strips the double slash from Windows network paths

A UNC path such as `\\server\share\file` should resolve to `//server/share/file`. `resolve` collapses repeated slashes and returns a path with one, which points somewhere else.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/index.spec.ts
```

It ends with:

```text
❯ test/index.spec.ts:490:14
    488|         expect(
    489|           (function_ as unknown as AnyFunction<unknown[]>)(...argument…
    490|         ).to.equal(_r(expected));
       |              ^
    491|         process.cwd = cwd;
    492|       });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[6/10]⎯

 FAIL  test/index.spec.ts > resolve > resolve('\\\\server\\share\\file','sub') should be '//server/share/file/sub'
AssertionError: expected '/server/share/file/sub' to equal '//server/share/file/sub'

Expected: "//server/share/file/sub"
Received: "/server/share/file/sub"

 ❯ test/index.spec.ts:481:14
    479|         expect(
    480|           (function_ as unknown as AnyFunction<unknown[]>)(...argument…
    481|         ).to.equal(_r(expected));
       |              ^
    482|       });
    483|       it(`${name}(${arguments_.map((i) => _s(i)).join(",")}) should be…

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[7/10]⎯

 FAIL  test/index.spec.ts > resolve > resolve('\\\\server\\share\\file','sub') should be '//server/share/file/sub' on Windows
AssertionError: expected '/server/share/file/sub' to equal '//server/share/file/sub'

Expected: "//server/share/file/sub"
Received: "/server/share/file/sub"

 ❯ test/index.spec.ts:490:14
    488|         expect(
    489|           (function_ as unknown as AnyFunction<unknown[]>)(...argument…
    490|         ).to.equal(_r(expected));
       |              ^
    491|         process.cwd = cwd;
    492|       });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[8/10]⎯

 Test Files  1 failed (1)
      Tests  10 failed | 369 passed (379)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
