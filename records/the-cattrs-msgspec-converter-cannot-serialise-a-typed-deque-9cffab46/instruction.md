# The cattrs msgspec converter cannot serialise a typed deque

A field typed as `deque[...]` is handed straight to msgspec, which fails with `Encoding objects of type collections.deque is unsupported`. The converter needs to unstructure it first.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/preconf/test_msgspec_cpython.py
```

It ends with:

```text
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
src/cattrs/preconf/msgspec.py:55: in dumps
    self.unstructure(obj, unstructure_as=unstructure_as), **kwargs
    ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
        kwargs     = {}
        obj        = test_deque_field_roundtrip.<locals>.Queue(pending=deque([1, 2]))
        self       = <cattrs.preconf.msgspec.MsgspecJsonConverter object at 0x107dc3800>
        unstructure_as = None
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

self = <cattrs.preconf.msgspec.MsgspecJsonConverter object at 0x107dc3800>
obj = test_deque_field_roundtrip.<locals>.Queue(pending=deque([1, 2]))
unstructure_as = None

    def unstructure(self, obj: Any, unstructure_as: Any = None) -> Any:
>       return self._unstructure_func.dispatch(
            obj.__class__ if unstructure_as is None else unstructure_as
        )(obj)
E       TypeError: Encoding objects of type collections.deque is unsupported

obj        = test_deque_field_roundtrip.<locals>.Queue(pending=deque([1, 2]))
self       = <cattrs.preconf.msgspec.MsgspecJsonConverter object at 0x107dc3800>
unstructure_as = None

src/cattrs/converters.py:360: TypeError
=============================== warnings summary ===============================
.venv/lib/python3.12/site-packages/_pytest/config/__init__.py:1434
  /app/.venv/lib/python3.12/site-packages/_pytest/config/__init__.py:1434: PytestConfigWarning: Unknown config option: typing_checkers

    self._warn_or_fail_if_strict(f"Unknown config option: {key}\n")

.venv/lib/python3.12/site-packages/_pytest/config/__init__.py:1434
  /app/.venv/lib/python3.12/site-packages/_pytest/config/__init__.py:1434: PytestConfigWarning: Unknown config option: typing_pyrefly_preset

    self._warn_or_fail_if_strict(f"Unknown config option: {key}\n")

-- Docs: https://docs.pytest.org/en/stable/how-to/capture-warnings.html
=========================== short test summary info ============================
FAILED tests/preconf/test_msgspec_cpython.py::test_deque_roundtrip[values0-deque1] - TypeError: Encoding objects of type collections.deque is unsupported
FAILED tests/preconf/test_msgspec_cpython.py::test_deque_roundtrip[values0-Deque1] - TypeError: Encoding objects of type collections.deque is unsupported
FAILED tests/preconf/test_msgspec_cpython.py::test_deque_roundtrip[values1-deque1] - TypeError: Encoding objects of type collections.deque is unsupported
FAILED tests/preconf/test_msgspec_cpython.py::test_deque_roundtrip[values1-Deque1] - TypeError: Encoding objects of type collections.deque is unsupported
FAILED tests/preconf/test_msgspec_cpython.py::test_deque_field_roundtrip[define] - TypeError: Encoding objects of type collections.deque is unsupported
FAILED tests/preconf/test_msgspec_cpython.py::test_deque_field_roundtrip[dataclass] - TypeError: Encoding objects of type collections.deque is unsupported
=================== 6 failed, 15 passed, 2 warnings in 1.14s ===================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
