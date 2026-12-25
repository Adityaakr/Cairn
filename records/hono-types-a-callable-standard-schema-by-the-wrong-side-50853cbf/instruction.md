# Hono types a callable Standard Schema by the wrong side

The upstream change corrects a type, and its test file is part of the normal test run. That run does not look at types, so it is green with and without the change.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run src/helper/handler/define-handler.test.ts
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
