# Updating a CRLF package.json changes its line endings and indentation

The indentation pattern matches line breaks as well as spaces, so a file with Windows line endings gives the wrong indent. The file is then written back with Unix line endings.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run test/programmatic/catalog.spec.ts test/programmatic/package-json.spec.ts
```

It ends with:

```text
101|
    102|     const updated = fs.readFileSync(filePath, 'utf-8')
    103|     expect(updated).toBe([
       |                     ^
    104|       '{',
    105|       '  "name": "test",',

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[4/5]⎯

 FAIL  test/programmatic/package-json.spec.ts > updatePackageJsonCatalogRefs - formatting preservation > preserves 4-space and tab indentation on CRLF files without blank lines
AssertionError: expected '{\n\n    "name": "test",\n\n    "devD…' to be '{\r\n    "name": "test",\r\n    "devD…' // Object.is equality

- Expected
+ Received

- {
+ {
+
-     "name": "test",
+     "name": "test",
+
-     "devDependencies": {
+     "devDependencies": {
+
-         "is-number": "catalog:"
+
+     "is-number": "catalog:"
+
-     }
+     }
- }
+ }

 ❯ test/programmatic/package-json.spec.ts:132:23
    130|
    131|       const updated = fs.readFileSync(filePath, 'utf-8')
    132|       expect(updated).toBe([
       |                       ^
    133|         '{',
    134|         `${indent}"name": "test",`,

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[5/5]⎯

 Test Files  2 failed (2)
      Tests  5 failed | 44 passed (49)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
