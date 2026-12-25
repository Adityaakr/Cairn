# allow_dash is ignored when a Typer argument is annotated as Path

With `allow_dash=True`, passing `-` should skip the file checks. When the parameter is annotated as `Path`, the value has already become a `Path`, never equals the string `-`, and the command fails with a usage error.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_coercion.py
```

It ends with:

```text
configfile: pyproject.toml
plugins: cov-7.1.0, xdist-3.8.0, sugar-1.1.1
collected 13 items

tests/test_coercion.py ...F.........                                     [100%]

=================================== FAILURES ===================================
___________________________ test_coercion_path_dash ____________________________

tmp_path = PosixPath('/tmp/pytest-of-adityakrx/pytest-0/test_coercion_path_dash0')

    def test_coercion_path_dash(tmp_path: Path) -> None:
        """Ensure that allow_dash=True is honored with a Path annotation."""
        existing = tmp_path / "config.txt"
        existing.write_text("hello\n", encoding="utf-8")
        app = typer.Typer()
        seen: list[Path] = []

        @app.command()
        def main(config: Path = typer.Argument(..., allow_dash=True, exists=True)):
            seen.append(config)

        # regression test, cf. #2020
        result = runner.invoke(app, ["-"])
>       assert result.exit_code == 0, result.output
E       AssertionError: Usage: main [OPTIONS] {config}
E         Try 'main --help' for help.
E         ╭─ Error ──────────────────────────────────────────────────────────────────────╮
E         │ Invalid value for 'config': path '-' does not exist.                         │
E         ╰──────────────────────────────────────────────────────────────────────────────╯
E
E       assert 2 == 0
E        +  where 2 = <Result SystemExit(2)>.exit_code

tests/test_coercion.py:67: AssertionError
=========================== short test summary info ============================
FAILED tests/test_coercion.py::test_coercion_path_dash - AssertionError: Usage: main [OPTIONS] {config}
  Try 'main --help' for help.
  ╭─ Error ──────────────────────────────────────────────────────────────────────╮
  │ Invalid value for 'config': path '-' does not exist.                         │
  ╰──────────────────────────────────────────────────────────────────────────────╯

assert 2 == 0
 +  where 2 = <Result SystemExit(2)>.exit_code
========================= 1 failed, 12 passed in 0.61s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
