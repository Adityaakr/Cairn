# tomlkit accepts vertical tabs and form feeds after a number

TOML allows only space and tab as whitespace. The parser hands the token to `int()` and `float()`, which strip other whitespace, so invalid documents parse without an error.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_parser.py
```

It ends with:

```text
def test_parser_rejects_non_toml_whitespace_after_numbers(doc: str) -> None:
>       with pytest.raises(ParseError):
E       Failed: DID NOT RAISE <class 'tomlkit.exceptions.ParseError'>

tests/test_parser.py:392: Failed
_____ test_parser_rejects_non_toml_whitespace_after_numbers[a={b=1\x0c}\n] _____

doc = 'a={b=1\x0c}\n'

    @pytest.mark.parametrize(
        "doc",
        [
            "a=1\x0b\n",
            "a=1.5\x0c\n",
            "a=0x1\x0b\n",
            "a=0b1\x0b\n",
            "a=0o7\x0c\n",
            "a=+1\x0b\n",
            "a=-1.5\x0c\n",
            "a=1\x85\n",
            "a=1\xa0\n",
            "a=1\u2028",
            "a=1\u2029",
            "a=1\x0b\nb=2\n",
            "a=[1\x0b]\n",
            "a={b=1\x0c}\n",
        ],
    )
    def test_parser_rejects_non_toml_whitespace_after_numbers(doc: str) -> None:
>       with pytest.raises(ParseError):
E       Failed: DID NOT RAISE <class 'tomlkit.exceptions.ParseError'>

tests/test_parser.py:392: Failed
=========================== short test summary info ============================
FAILED tests/test_parser.py::test_parser_rejects_non_toml_whitespace_after_numbers[a=1\x0b\n] - Failed: DID NOT RAISE <class 'tomlkit.exceptions.ParseError'>
FAILED tests/test_parser.py::test_parser_rejects_non_toml_whitespace_after_numbers[a=1.5\x0c\n] - Failed: DID NOT RAISE <class 'tomlkit.exceptions.ParseError'>
FAILED tests/test_parser.py::test_parser_rejects_non_toml_whitespace_after_numbers[a=0x1\x0b\n] - Failed: DID NOT RAISE <class 'tomlkit.exceptions.ParseError'>
FAILED tests/test_parser.py::test_parser_rejects_non_toml_whitespace_after_numbers[a=0b1\x0b\n] - Failed: DID NOT RAISE <class 'tomlkit.exceptions.ParseError'>
FAILED tests/test_parser.py::test_parser_rejects_non_toml_whitespace_after_numbers[a=0o7\x0c\n] - Failed: DID NOT RAISE <class 'tomlkit.exceptions.ParseError'>
FAILED tests/test_parser.py::test_parser_rejects_non_toml_whitespace_after_numbers[a=+1\x0b\n] - Failed: DID NOT RAISE <class 'tomlkit.exceptions.ParseError'>
FAILED tests/test_parser.py::test_parser_rejects_non_toml_whitespace_after_numbers[a=-1.5\x0c\n] - Failed: DID NOT RAISE <class 'tomlkit.exceptions.ParseError'>
FAILED tests/test_parser.py::test_parser_rejects_non_toml_whitespace_after_numbers[a=1\x0b\nb=2\n] - Failed: DID NOT RAISE <class 'tomlkit.exceptions.ParseError'>
FAILED tests/test_parser.py::test_parser_rejects_non_toml_whitespace_after_numbers[a=[1\x0b]\n] - Failed: DID NOT RAISE <class 'tomlkit.exceptions.ParseError'>
FAILED tests/test_parser.py::test_parser_rejects_non_toml_whitespace_after_numbers[a={b=1\x0c}\n] - Failed: DID NOT RAISE <class 'tomlkit.exceptions.ParseError'>
======================== 10 failed, 107 passed in 0.10s ========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
