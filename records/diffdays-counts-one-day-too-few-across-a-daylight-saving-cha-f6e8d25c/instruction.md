# diffDays() counts one day too few across a daylight saving change

The upstream test only fails on a device in a timezone that has daylight saving. In a clean environment set to UTC, it passes with and without the fix.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run src/__tests__/diff.spec.ts src/__tests__/diffDays.spec.ts src/__tests__/diffWeeks.spec.ts
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
