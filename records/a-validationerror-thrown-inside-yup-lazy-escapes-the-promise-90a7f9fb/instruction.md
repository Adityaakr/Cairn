# A ValidationError thrown inside yup lazy() escapes the promise

When a `lazy` builder throws a `ValidationError`, `validate()` throws it at once instead of returning a rejected promise. Callers that only handle rejections miss it.

The repo is in `/app`. This check fails when run from `/app`:

```sh
yarn jest test/lazy.ts
```

It ends with:

```text
FAIL test/lazy.ts
  lazy
    ✓ should throw on a non-schema value (4 ms)
    mapper
      ✓ should call with value (2 ms)
      ✓ should call with context (1 ms)
      ✓ should call with context when nested: #1799 (1 ms)
      ✓ should allow meta (1 ms)
      ✕ should allow throwing validation error in builder

  ● lazy › mapper › should allow throwing validation error in builder

    ValidationError: oops

      65 |     it('should allow throwing validation error in builder', async () => {
      66 |       const schema = lazy(() => {
    > 67 |         throw new ValidationError('oops');
         |               ^
      68 |       });
      69 |
      70 |       await expect(schema.validate(value)).rejects.toThrowError('oops');

      at Lazy.builder (test/lazy.ts:67:15)
      at Lazy._resolve (src/Lazy.ts:64:23)
      at Lazy.validate (src/Lazy.ts:116:17)
      at Object.<anonymous> (test/lazy.ts:70:27)

Test Suites: 1 failed, 1 total
Tests:       1 failed, 5 passed, 6 total
Snapshots:   0 total
Ran all test suites matching /test\/lazy.ts/i.
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
