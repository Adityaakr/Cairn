# Click help shows an empty [env var: ] when envvar is an empty value

An option with an empty string or an empty list as `envvar` prints a label with nothing in it, and the automatic name built from the prefix is never used.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_options.py
```

It ends with:

```text
FAILED tests/test_options.py::test_show_envvar_empty[None-  --units TEXT\n-] - AssertionError: assert '  --units TEXT\n' in 'Usage: cli [OPTIONS]\n\nOptions:\n  --units TEXT  [env var: ]\n  --help        Show this message and exit.\n'
 +  where 'Usage: cli [OPTIONS]\n\nOptions:\n  --units TEXT  [env var: ]\n  --help        Show this message and exit.\n' = <Result okay>.output
FAILED tests/test_options.py::test_show_envvar_empty[WEATHER-  --units TEXT  [env var: WEATHER_UNITS]\n-envvar1] - AssertionError: assert '  --units TEXT  [env var: WEATHER_UNITS]\n' in 'Usage: cli [OPTIONS]\n\nOptions:\n  --units TEXT  [env var: ]\n  --help        Show this message and exit.\n'
 +  where 'Usage: cli [OPTIONS]\n\nOptions:\n  --units TEXT  [env var: ]\n  --help        Show this message and exit.\n' = <Result okay>.output
FAILED tests/test_options.py::test_show_envvar_empty[WEATHER-  --units TEXT  [env var: WEATHER_UNITS]\n-] - AssertionError: assert '  --units TEXT  [env var: WEATHER_UNITS]\n' in 'Usage: cli [OPTIONS]\n\nOptions:\n  --units TEXT  [env var: ]\n  --help        Show this message and exit.\n'
 +  where 'Usage: cli [OPTIONS]\n\nOptions:\n  --units TEXT  [env var: ]\n  --help        Show this message and exit.\n' = <Result okay>.output
FAILED tests/test_options.py::test_missing_envvar_sequence[envvar1-'--units' (env var: 'UNITS')] - assert "Error: Missing option '--units' (env var: 'UNITS')." in "Usage: cli [OPTIONS]\nTry 'cli --help' for help.\n\nError: Missing option '--units' (env var: '['UNITS']').\n"
 +  where "Usage: cli [OPTIONS]\nTry 'cli --help' for help.\n\nError: Missing option '--units' (env var: '['UNITS']').\n" = <Result SystemExit(2)>.output
FAILED tests/test_options.py::test_missing_envvar_sequence[envvar2-'--units' (env var: 'WEATHER_UNITS', 'UNITS')] - assert "Error: Missing option '--units' (env var: 'WEATHER_UNITS', 'UNITS')." in "Usage: cli [OPTIONS]\nTry 'cli --help' for help.\n\nError: Missing option '--units' (env var: '['WEATHER_UNITS', 'UNITS']').\n"
 +  where "Usage: cli [OPTIONS]\nTry 'cli --help' for help.\n\nError: Missing option '--units' (env var: '['WEATHER_UNITS', 'UNITS']').\n" = <Result SystemExit(2)>.output
FAILED tests/test_options.py::test_missing_envvar_sequence[envvar3-'--units' (env var: 'WEATHER_UNITS', 'UNITS')] - assert "Error: Missing option '--units' (env var: 'WEATHER_UNITS', 'UNITS')." in "Usage: cli [OPTIONS]\nTry 'cli --help' for help.\n\nError: Missing option '--units' (env var: '('WEATHER_UNITS', 'UNITS')').\n"
 +  where "Usage: cli [OPTIONS]\nTry 'cli --help' for help.\n\nError: Missing option '--units' (env var: '('WEATHER_UNITS', 'UNITS')').\n" = <Result SystemExit(2)>.output
FAILED tests/test_options.py::test_missing_envvar_sequence[envvar4-'--units'] - assert "Error: Missing option '--units'." in "Usage: cli [OPTIONS]\nTry 'cli --help' for help.\n\nError: Missing option '--units' (env var: '[]').\n"
 +  where "Usage: cli [OPTIONS]\nTry 'cli --help' for help.\n\nError: Missing option '--units' (env var: '[]').\n" = <Result SystemExit(2)>.output
FAILED tests/test_options.py::test_missing_envvar_sequence[-'--units'] - assert "Error: Missing option '--units'." in "Usage: cli [OPTIONS]\nTry 'cli --help' for help.\n\nError: Missing option '--units' (env var: '').\n"
 +  where "Usage: cli [OPTIONS]\nTry 'cli --help' for help.\n\nError: Missing option '--units' (env var: '').\n" = <Result SystemExit(2)>.output
======================== 9 failed, 667 passed in 0.82s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
