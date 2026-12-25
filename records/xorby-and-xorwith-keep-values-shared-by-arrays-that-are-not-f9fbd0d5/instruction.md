# xorBy and xorWith keep values shared by arrays that are not adjacent

With three or more arrays, only neighbours are compared. A value in the first and the third array should be left out, but it stays in the result.

The repo is in `/app`. This check fails when run from `/app`:

```sh
npx vitest run src/compat/array/xorBy.spec.ts src/compat/array/xorWith.spec.ts
```

It ends with:

```text
2.3,
    3.4,
    4.6,
  ]

 ❯ src/compat/array/xorBy.spec.ts:79:62
     77|   });
     78|   it('should exclude values shared by arrays that are not next to each…
     79|     expect(xorBy([1.2, 2.3], [3.4], [1.5, 4.6], Math.floor)).toEqual([…
       |                                                              ^
     80|     expect(xorBy([{ x: 1 }, { x: 2 }], [{ x: 3 }], [{ x: 1 }], 'x')).t…
     81|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  |es-toolkit| src/compat/array/xorWith.spec.ts > xorWith > should exclude values shared by arrays that are not next to each other
AssertionError: expected [ { x: 1 }, { x: 2 }, { x: 3 } ] to deeply equal [ { x: 2 }, { x: 3 } ]

- Expected
+ Received

@@ -1,7 +1,10 @@
  [
    {
+     "x": 1,
+   },
+   {
      "x": 2,
    },
    {
      "x": 3,
    },

 ❯ src/compat/array/xorWith.spec.ts:73:79
     71|     const comparator = (a: { x: number }, b: { x: number }) => a.x ===…
     72|
     73|     expect(xorWith([{ x: 1 }, { x: 2 }], [{ x: 3 }], [{ x: 1 }], compa…
       |                                                                               ^
     74|   });
     75|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯

 Test Files  2 failed (2)
      Tests  2 failed | 22 passed (24)
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
