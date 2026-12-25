# typescript 7.1.2 turns the type check of antfu/utils red

At this commit `npx tsc --noEmit` passes with typescript 5.9.2, the version in the lockfile.

With typescript 7.1.2 and nothing else asked for, it fails. Make it pass with typescript 7.1.2 still installed.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx tsc --noEmit
```

It ends with:

```text
tsconfig.json(6,25): error TS5108: Option 'moduleResolution=node10' has been removed. Please remove it from your configuration.
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
