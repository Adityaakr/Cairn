# The Strict generic flag makes yaml's document types hard to use

The upstream change is about types only. The tests it touches pass on the old code as well, so they cannot show that anything was fixed.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run tests/clone.ts tests/doc/YAML-1.2.spec.ts tests/node-to-js.ts
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
