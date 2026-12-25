# tomlkit writes the __str__ of a string enum instead of its value

`dumps()` calls `str(s)` on string subclasses, which runs an overridden `__str__`. A string enum is written under its display name, and the value does not survive a round trip.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_utils.py
```

It ends with:

```text
E         ? +     +

tests/test_utils.py:91: AssertionError
_______________________ test_dumps_str_enum_writes_value _______________________

    def test_dumps_str_enum_writes_value() -> None:
        """Issue #725: ``dumps`` wrote ``"Color.RED"`` instead of ``"red"``."""
        document = tomlkit.document()
        document["color"] = _Color.RED

>       assert tomlkit.dumps(document) == 'color = "red"\n'
E       assert 'color = "_Color.RED"\n' == 'color = "red"\n'
E         - color = "red"
E         + color = "_Color.RED"

tests/test_utils.py:108: AssertionError
_____________ test_dumps_str_subclass_with_custom_str_round_trips ______________

    def test_dumps_str_subclass_with_custom_str_round_trips() -> None:
        """Issue #725: the emitted document could not be re-parsed."""
        document = tomlkit.document()
        document["k"] = _Quoted("shown")

        dumped = tomlkit.dumps(document)

>       assert dumped == 'k = "shown"\n'
E       assert 'k = ""shown""\n' == 'k = "shown"\n'
E         - k = "shown"
E         + k = ""shown""
E         ?     +       +

tests/test_utils.py:118: AssertionError
=========================== short test summary info ============================
FAILED tests/test_utils.py::test_escape_string_str_subclass_stays_plain_str - assert '"plain"' == 'plain'
  - plain
  + "plain"
  ? +     +
FAILED tests/test_utils.py::test_dumps_str_enum_writes_value - assert 'color = "_Color.RED"\n' == 'color = "red"\n'
  - color = "red"
  + color = "_Color.RED"
FAILED tests/test_utils.py::test_dumps_str_subclass_with_custom_str_round_trips - assert 'k = ""shown""\n' == 'k = "shown"\n'
  - k = "shown"
  + k = ""shown""
  ?     +       +
========================= 3 failed, 10 passed in 0.07s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
