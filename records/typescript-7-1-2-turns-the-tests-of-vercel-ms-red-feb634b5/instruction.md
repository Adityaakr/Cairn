# typescript 7.1.2 turns the tests of vercel/ms red

At this commit `npx jest` passes with typescript 5.8.3, the version in the lockfile.

With typescript 7.1.2 and nothing else asked for, it fails. Make it pass with typescript 7.1.2 still installed.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx jest
```

It ends with:

```text
@babel+core@7.28.0_@jest+transform@30.0.5_@jest+types@30.0.5_babel-jest@_c4277098857b34a56303349e418fd717/node_modules/ts-jest/dist/legacy/ts-jest-transformer.js:249:30)
      at ScriptTransformer._getCacheKey (node_modules/.pnpm/@jest+transform@30.0.5/node_modules/@jest/transform/build/index.js:195:41)
      at ScriptTransformer._getFileCachePath (node_modules/.pnpm/@jest+transform@30.0.5/node_modules/@jest/transform/build/index.js:231:27)
      at ScriptTransformer.transformSource (node_modules/.pnpm/@jest+transform@30.0.5/node_modules/@jest/transform/build/index.js:402:32)
      at ScriptTransformer._transformAndBuildScript (node_modules/.pnpm/@jest+transform@30.0.5/node_modules/@jest/transform/build/index.js:519:40)
      at ScriptTransformer.transform (node_modules/.pnpm/@jest+transform@30.0.5/node_modules/@jest/transform/build/index.js:558:19)

FAIL src/parse.test.ts
  ● Test suite failed to run

    TypeError: Cannot read properties of undefined (reading 'fileExists')

      at ConfigSet._resolveTsConfig (node_modules/.pnpm/ts-jest@29.4.0_@babel+core@7.28.0_@jest+transform@30.0.5_@jest+types@30.0.5_babel-jest@_c4277098857b34a56303349e418fd717/node_modules/ts-jest/dist/legacy/config/config-set.js:517:97)
      at ConfigSet._getAndResolveTsConfig (node_modules/.pnpm/ts-jest@29.4.0_@babel+core@7.28.0_@jest+transform@30.0.5_@jest+types@30.0.5_babel-jest@_c4277098857b34a56303349e418fd717/node_modules/ts-jest/dist/legacy/config/config-set.js:429:29)
      at ConfigSet._setupConfigSet (node_modules/.pnpm/ts-jest@29.4.0_@babel+core@7.28.0_@jest+transform@30.0.5_@jest+types@30.0.5_babel-jest@_c4277098857b34a56303349e418fd717/node_modules/ts-jest/dist/legacy/config/config-set.js:323:36)
      at new ConfigSet (node_modules/.pnpm/ts-jest@29.4.0_@babel+core@7.28.0_@jest+transform@30.0.5_@jest+types@30.0.5_babel-jest@_c4277098857b34a56303349e418fd717/node_modules/ts-jest/dist/legacy/config/config-set.js:206:14)
      at TsJestTransformer._createConfigSet (node_modules/.pnpm/ts-jest@29.4.0_@babel+core@7.28.0_@jest+transform@30.0.5_@jest+types@30.0.5_babel-jest@_c4277098857b34a56303349e418fd717/node_modules/ts-jest/dist/legacy/ts-jest-transformer.js:119:16)
      at TsJestTransformer._configsFor (node_modules/.pnpm/ts-jest@29.4.0_@babel+core@7.28.0_@jest+transform@30.0.5_@jest+types@30.0.5_babel-jest@_c4277098857b34a56303349e418fd717/node_modules/ts-jest/dist/legacy/ts-jest-transformer.js:98:34)
      at TsJestTransformer.getCacheKey (node_modules/.pnpm/ts-jest@29.4.0_@babel+core@7.28.0_@jest+transform@30.0.5_@jest+types@30.0.5_babel-jest@_c4277098857b34a56303349e418fd717/node_modules/ts-jest/dist/legacy/ts-jest-transformer.js:249:30)
      at ScriptTransformer._getCacheKey (node_modules/.pnpm/@jest+transform@30.0.5/node_modules/@jest/transform/build/index.js:195:41)
      at ScriptTransformer._getFileCachePath (node_modules/.pnpm/@jest+transform@30.0.5/node_modules/@jest/transform/build/index.js:231:27)
      at ScriptTransformer.transformSource (node_modules/.pnpm/@jest+transform@30.0.5/node_modules/@jest/transform/build/index.js:402:32)
      at ScriptTransformer._transformAndBuildScript (node_modules/.pnpm/@jest+transform@30.0.5/node_modules/@jest/transform/build/index.js:519:40)
      at ScriptTransformer.transform (node_modules/.pnpm/@jest+transform@30.0.5/node_modules/@jest/transform/build/index.js:558:19)

Test Suites: 4 failed, 4 total
Tests:       0 total
Snapshots:   0 total
Ran all test suites.
Test results written to: ../out/report
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
