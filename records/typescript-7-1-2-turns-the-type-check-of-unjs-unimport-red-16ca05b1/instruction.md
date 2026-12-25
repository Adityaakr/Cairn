# typescript 7.1.2 turns the type check of unjs/unimport red

At this commit `npx tsc --noEmit` passes with typescript 6.0.3, the version in the lockfile.

With typescript 7.1.2 and nothing else asked for, it fails. Make it pass with typescript 7.1.2 still installed.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx tsc --noEmit
```

It ends with:

```text
.
test/dts.test.ts(282,20): error TS2339: Property 'ModuleKind' does not exist on type 'typeof import("/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version")'.
test/dts.test.ts(283,30): error TS2339: Property 'ModuleResolutionKind' does not exist on type 'typeof import("/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version")'.
test/dts.test.ts(284,20): error TS2339: Property 'ScriptTarget' does not exist on type 'typeof import("/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version")'.
test/dts.test.ts(288,25): error TS2339: Property 'getPreEmitDiagnostics' does not exist on type 'typeof import("/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version")'.
test/dts.test.ts(288,61): error TS7006: Parameter 'diagnostic' implicitly has an 'any' type.
test/dts.test.ts(289,23): error TS2339: Property 'flattenDiagnosticMessageText' does not exist on type 'typeof import("/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version")'.
test/dts.test.ts(312,21): error TS2694: Namespace '"/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version"' has no exported member 'CompilerOptions'.
test/dts.test.ts(316,16): error TS2339: Property 'ScriptTarget' does not exist on type 'typeof import("/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version")'.
test/dts.test.ts(317,16): error TS2339: Property 'ModuleKind' does not exist on type 'typeof import("/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version")'.
test/dts.test.ts(318,26): error TS2339: Property 'ModuleResolutionKind' does not exist on type 'typeof import("/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version")'.
test/dts.test.ts(322,23): error TS2339: Property 'createCompilerHost' does not exist on type 'typeof import("/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version")'.
test/dts.test.ts(342,18): error TS2694: Namespace '"/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version"' has no exported member 'CompilerHost'.
test/dts.test.ts(344,17): error TS7006: Parameter 'f' implicitly has an 'any' type.
test/dts.test.ts(345,15): error TS7006: Parameter 'f' implicitly has an 'any' type.
test/dts.test.ts(346,21): error TS7006: Parameter 'f' implicitly has an 'any' type.
test/dts.test.ts(346,24): error TS7006: Parameter 'lv' implicitly has an 'any' type.
test/dts.test.ts(346,28): error TS7006: Parameter 'onErr' implicitly has an 'any' type.
test/dts.test.ts(346,35): error TS7006: Parameter 'create' implicitly has an 'any' type.
test/dts.test.ts(349,14): error TS2339: Property 'createSourceFile' does not exist on type 'typeof import("/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version")'.
test/dts.test.ts(353,22): error TS2339: Property 'createProgram' does not exist on type 'typeof import("/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version")'.
test/dts.test.ts(354,26): error TS2339: Property 'getPreEmitDiagnostics' does not exist on type 'typeof import("/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version")'.
test/dts.test.ts(355,10): error TS7006: Parameter 'd' implicitly has an 'any' type.
test/dts.test.ts(355,18): error TS2339: Property 'flattenDiagnosticMessageText' does not exist on type 'typeof import("/app/node_modules/.pnpm/typescript@7.1.2/node_modules/typescript/lib/version")'.
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
