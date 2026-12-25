# attrs turns a forward-referenced ClassVar into a field

`ForwardRef('ClassVar[str]')` is not recognised as a class variable, because only plain strings and real annotations are checked.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_annotations.py
```

It ends with:

```text
============================= test session starts ==============================
platform darwin -- Python 3.12.15, pytest-9.1.1, pluggy-1.6.0
rootdir: /app
configfile: pyproject.toml
plugins: xdist-3.8.0, hypothesis-6.163.1
collected 50 items

tests/test_annotations.py .........................ss................... [ 92%]
...F                                                                     [100%]

=================================== FAILURES ===================================
__________________________ test_is_class_var[annot4] ___________________________

annot = ForwardRef('ClassVar[str]')

    @pytest.mark.parametrize(
        "annot",
        [
            typing.ClassVar,
            "typing.ClassVar",
            "'typing.ClassVar[dict]'",
            "t.ClassVar[int]",
            typing.ForwardRef("ClassVar[str]"),
        ],
    )
    def test_is_class_var(annot):
        """
        ClassVars are detected, even if they're a string or quoted.
        """
>       assert _is_class_var(annot)
E       AssertionError: assert False
E        +  where False = _is_class_var(ForwardRef('ClassVar[str]'))

tests/test_annotations.py:718: AssertionError
=========================== short test summary info ============================
SKIPPED [2] tests/test_annotations.py:437: Python 3.14 changed annotation evaluation behavior.
FAILED tests/test_annotations.py::test_is_class_var[annot4] - AssertionError: assert False
 +  where False = _is_class_var(ForwardRef('ClassVar[str]'))
=================== 1 failed, 47 passed, 2 skipped in 0.08s ====================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
