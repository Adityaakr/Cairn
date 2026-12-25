# Formatting SQL with many unclosed quotes takes quadratic time

`split_unquoted_newlines` uses a regex that scans to the end of the text for every quote that never closes. `format()` runs it on each statement, so a small input full of unclosed quotes takes seconds.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_dos_prevention.py tests/test_utils.py
```

It ends with:

```text
============================= test session starts ==============================
platform darwin -- Python 3.12.15, pytest-9.0.3, pluggy-1.6.0
rootdir: /app
configfile: pyproject.toml
plugins: anyio-4.14.2
collected 24 items

tests/test_dos_prevention.py .......F                                    [ 33%]
tests/test_utils.py ................                                     [100%]

=================================== FAILURES ===================================
___________________ test_unterminated_quotes_format_under_1s ___________________

    def test_unterminated_quotes_format_under_1s():
        """format() must not be quadratic on many unterminated quotes.

        split_unquoted_newlines() used a regex that scanned to the end of the
        text for every unterminated quote, so this 40 KB payload took several
        seconds (GHSA-3r5h-5jcg-gmgg).
        """
        for sql in ('"\\' * 20000, "'\\" * 20000):
            t0 = time.perf_counter()
            sqlparse.format(sql)
            dt = time.perf_counter() - t0
>           assert dt < 1.0, f'format took {dt:.2f}s, expected sub-second'
E           AssertionError: format took 17.55s, expected sub-second
E           assert 17.554480082995724 < 1.0

tests/test_dos_prevention.py:133: AssertionError
=========================== short test summary info ============================
FAILED tests/test_dos_prevention.py::test_unterminated_quotes_format_under_1s - AssertionError: format took 17.55s, expected sub-second
assert 17.554480082995724 < 1.0
======================== 1 failed, 23 passed in 18.74s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
