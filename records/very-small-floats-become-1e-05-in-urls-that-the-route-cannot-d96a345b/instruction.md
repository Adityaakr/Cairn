# Very small floats become /1e-05 in URLs that the route cannot match

`str()` switches to scientific notation for small numbers, and the float converter does not accept that form. The built URL leads to a 404.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_routing.py
```

It ends with:

```text
============================= test session starts ==============================
platform darwin -- Python 3.12.15, pytest-9.0.2, pluggy-1.6.0
rootdir: /app
configfile: pyproject.toml
plugins: timeout-2.4.0
collected 148 items

tests/test_routing.py ......................F........................... [ 33%]
........................................................................ [ 82%]
..........................                                               [100%]

=================================== FAILURES ===================================
___________________________ test_float_no_scientific ___________________________

    def test_float_no_scientific():
        map = r.Map([r.Rule("/<float:v>", endpoint="a")])
        adapter = map.bind("test.example")
>       assert "e" not in adapter.build("a", {"v": 0.00001})
E       AssertionError: assert 'e' not in '/1e-05'
E
E         'e' is contained here:
E           /1e-05
E         ?   +

tests/test_routing.py:493: AssertionError
=========================== short test summary info ============================
FAILED tests/test_routing.py::test_float_no_scientific - AssertionError: assert 'e' not in '/1e-05'

  'e' is contained here:
    /1e-05
  ?   +
======================== 1 failed, 147 passed in 1.65s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
