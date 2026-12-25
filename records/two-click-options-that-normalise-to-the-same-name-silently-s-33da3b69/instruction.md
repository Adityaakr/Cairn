# Two Click options that normalise to the same name silently shadow each other

With `token_normalize_func`, two different option names can become the same string. One of them can then never be reached, and Click says nothing about it. It should raise a `TypeError` that names both.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_options.py
```

It ends with:

```text
@pytest.mark.parametrize(
        ("params", "first", "second"),
        [
            pytest.param(
                [click.Option(["-s/-S"], default=None)], "-s", "-S", id="secondary"
            ),
            pytest.param(
                [
                    click.Option(["-v", "verbose"], is_flag=True),
                    click.Option(["-V", "version"], is_flag=True),
                ],
                "-v",
                "-V",
                id="separate options",
            ),
            pytest.param(
                [
                    click.Option(["-V", "version"], is_flag=True),
                    click.Option(["-v", "verbose"], is_flag=True),
                ],
                "-V",
                "-v",
                id="separate options reversed",
            ),
        ],
    )
    def test_option_names_collide_after_normalization(params, first, second):
        """Names that only become equal after normalization would silently make one
        of them unreachable.
        """
        cli = click.Command(
            "cli", params=params, context_settings={"token_normalize_func": str.lower}
        )

>       with pytest.raises(TypeError, match=f"'{first}' and '{second}' both normalize"):
             ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
E       Failed: DID NOT RAISE <class 'TypeError'>

tests/test_options.py:3821: Failed
=========================== short test summary info ============================
FAILED tests/test_options.py::test_option_names_collide_after_normalization[secondary] - Failed: DID NOT RAISE <class 'TypeError'>
FAILED tests/test_options.py::test_option_names_collide_after_normalization[separate options] - Failed: DID NOT RAISE <class 'TypeError'>
FAILED tests/test_options.py::test_option_names_collide_after_normalization[separate options reversed] - Failed: DID NOT RAISE <class 'TypeError'>
======================== 3 failed, 729 passed in 1.08s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
