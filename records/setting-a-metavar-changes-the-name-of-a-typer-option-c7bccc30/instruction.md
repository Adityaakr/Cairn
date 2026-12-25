# Setting a metavar changes the name of a Typer option

When the metavar matches the parameter name apart from its case, Typer uses the metavar as the flag. The documented lowercase option then fails.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_core.py
```

It ends with:

```text
@app.command()
        def main(
            arg1: int,
            arg2: int = 42,
            arg3: int = typer.Argument(...),
            ARG4: int = typer.Argument(42),
            ARG5: int = typer.Option(...),
            arg6: int = typer.Option(42),
            arg7: int = typer.Argument(42, metavar="meta7"),
            arg8: int = typer.Argument(metavar="ARG8"),
            arg9: int = typer.Option(metavar="ARG9"),
        ):
            print(
                f"arg1={arg1} arg2={arg2} arg3={arg3} ARG4={ARG4} ARG5={ARG5} "
                f"arg6={arg6} arg7={arg7} arg8={arg8} arg9={arg9}"
            )

        result = runner.invoke(
            app,
            [
                "1",
                "3",
                "4",
                "7",
                "8",
                "--arg2",
                "2",
                "--ARG5",
                "5",
                "--arg6",
                "6",
                "--arg9",
                "9",
            ],
        )
>       assert result.exit_code == 0
E       assert 2 == 0
E        +  where 2 = <Result SystemExit(2)>.exit_code

tests/test_core.py:420: AssertionError
=========================== short test summary info ============================
FAILED tests/test_core.py::test_parameter_name_casing - assert 2 == 0
 +  where 2 = <Result SystemExit(2)>.exit_code
========================= 1 failed, 27 passed in 0.50s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
