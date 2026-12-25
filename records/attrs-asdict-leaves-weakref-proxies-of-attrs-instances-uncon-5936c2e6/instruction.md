# attrs.asdict() leaves weakref proxies of attrs instances unconverted

`asdict()` looks up attrs fields on `type(value)`. For a `weakref.proxy` that is the proxy type, so the nested instance is copied into the result as it is instead of becoming a dict.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_funcs.py
```

It ends with:

```text
E                   {
E         -             'item': <weakproxy at 0x1075d16c0 to C at 0x1071093d0>,
E         +             'x': 1,
E         +             'y': 2,
E         +         },
E         +         {
E         +             'item': {
E         +                 'x': 1,
E         +                 'y': 2,
E         +             },
E                   },
E               ],
E           }

tests/test_funcs.py:114: AssertionError
=========================== short test summary info ============================
FAILED tests/test_funcs.py::TestAsDict::test_weakref_proxy - AssertionError: assert {'x': {'x': 1... 1, 'y': 2}}]} == {'x': <weakpr...x1071093d0>}]}

  Differing items:
  {'y': [{'x': 1, 'y': 2}, {'item': {'x': 1, 'y': 2}}]} != {'y': [<weakproxy at 0x1075d16c0 to C at 0x1071093d0>, {'item': <weakproxy at 0x1075d16c0 to C at 0x1071093d0>}]}
  {'x': {'x': 1, 'y': 2}} != {'x': <weakproxy at 0x1075d16c0 to C at 0x1071093d0>}

  Full diff: (-: missing in left side, +: extra in left side)
    {
  -     'x': <weakproxy at 0x1075d16c0 to C at 0x1071093d0>,
  +     'x': {
  +         'x': 1,
  +         'y': 2,
  +     },
        'y': [
  -         <weakproxy at 0x1075d16c0 to C at 0x1071093d0>,
            {
  -             'item': <weakproxy at 0x1075d16c0 to C at 0x1071093d0>,
  +             'x': 1,
  +             'y': 2,
  +         },
  +         {
  +             'item': {
  +                 'x': 1,
  +                 'y': 2,
  +             },
            },
        ],
    }
========================= 1 failed, 62 passed in 1.98s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
