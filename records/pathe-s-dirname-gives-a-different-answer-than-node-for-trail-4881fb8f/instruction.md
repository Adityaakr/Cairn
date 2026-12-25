# pathe's dirname() gives a different answer than Node for trailing slashes

Only one trailing slash is removed before the path is split, so `dirname('aa//')` returns `aa` where Node returns `.`. `parse` and `extname` have related problems.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/index.spec.ts
```

It ends with:

```text
FAIL  test/index.spec.ts > extname > extname('trailing.dir/') should be '.dir' on Windows
AssertionError: expected '' to equal '.dir'

- Expected
+ Received

- .dir

 ❯ test/index.spec.ts:483:14
    481|         expect(
    482|           (function_ as unknown as AnyFunction<unknown[]>)(...argument…
    483|         ).to.equal(_r(expected));
       |              ^
    484|         process.cwd = cwd;
    485|       });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[14/19]⎯

 FAIL  test/index.spec.ts > parse
AssertionError: expected { root: '', dir: '.', …(3) } to deeply equal { root: '', dir: '', …(3) }

- Expected
+ Received

  {
    "base": "file.txt",
-   "dir": "",
+   "dir": ".",
    "ext": ".txt",
    "name": "file",
    "root": "",
  }

 ❯ test/index.spec.ts:261:37
    259|   });
    260|   // No directory segment -> empty `dir` (matches node, not ".")
    261|   expect(parse("file.txt")).to.deep.equal({
       |                                     ^
    262|     root: "",
    263|     dir: "",

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[15/19]⎯

 Test Files  1 failed (1)
      Tests  19 failed | 350 passed (369)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
