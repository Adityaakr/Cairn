# exec() drops the leading ./ and cannot find a local command

`exec` normalises the command path before it starts the process. `./script` becomes `script`, which is looked up on the PATH instead of in the working directory.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run src/server/exec.spec.ts
```

It ends with:

```text
RUN  v4.1.10 /app

 ❯ |es-toolkit| src/server/exec.spec.ts (10 tests | 1 failed) 243ms
     ✓ captures stdout 33ms
     ✓ captures stderr 29ms
     ✓ sets exitCode for non-zero exits when throwOnNonZeroExitCode is false 32ms
     ✓ throws when exitCode is non-zero and throwOnNonZeroExitCode is true 28ms
     ✓ supports stdin passed as a string 30ms
     ✓ supports empty stdin strings 29ms
     × runs a relative command from the working directory 4ms
     ✓ rejects with ExecError when the command cannot be spawned 4ms
     ✓ rejects when aborted via signal 2ms
     ✓ rejects when timing out 51ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  |es-toolkit| src/server/exec.spec.ts > exec > runs a relative command from the working directory
Error: spawn script.sh ENOENT
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  1 failed | 9 passed (10)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
