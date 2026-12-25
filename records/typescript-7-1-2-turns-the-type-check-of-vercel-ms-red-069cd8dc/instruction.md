# typescript 7.1.2 turns the type check of vercel/ms red

At this commit `npx tsc --noEmit` passes with typescript 5.8.3, the version in the lockfile.

With typescript 7.1.2 and nothing else asked for, it fails. Make it pass with typescript 7.1.2 still installed.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx tsc --noEmit
```

It ends with:

```text
node_modules/.pnpm/@jest+environment@30.0.5/node_modules/@jest/environment/build/index.d.ts(8,23): error TS2591: Cannot find name 'vm'. Do you need to install type definitions for node? Try `npm i --save-dev @types/node` and then add 'node' to the types field in your tsconfig.
node_modules/.pnpm/@jest+environment@30.0.5/node_modules/@jest/environment/build/index.d.ts(421,30): error TS2304: Cannot find name 'NodeModule'.
node_modules/.pnpm/@jest+types@30.0.5/node_modules/@jest/types/build/index.d.ts(8,32): error TS2591: Cannot find name 'process'. Do you need to install type definitions for node? Try `npm i --save-dev @types/node` and then add 'node' to the types field in your tsconfig.
node_modules/.pnpm/@jest+types@30.0.5/node_modules/@jest/types/build/index.d.ts(715,28): error TS2503: Cannot find namespace 'NodeJS'.
node_modules/.pnpm/@jest+types@30.0.5/node_modules/@jest/types/build/index.d.ts(716,29): error TS2503: Cannot find namespace 'NodeJS'.
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
