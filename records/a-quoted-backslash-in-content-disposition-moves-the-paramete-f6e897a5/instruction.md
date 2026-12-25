# A quoted backslash in Content-Disposition moves the parameter boundary

`parse_options_header` counts quotes and escaped quotes separately, so a header value that ends in an escaped backslash is read as still open. Text inside the quotes then becomes a separate parameter, and `filename` is lost.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_multipart.py
```

It ends with:

```text
============================= test session starts ==============================
platform darwin -- Python 3.12.15, pytest-9.1.1, pluggy-1.7.0
codspeed: 5.0.3 (disabled, mode: walltime, callgraph: not supported, timer_resolution: 41.7ns)
rootdir: /app
configfile: pyproject.toml
plugins: cov-7.1.0, timeout-2.4.0, codspeed-5.0.3
collected 191 items

tests/test_multipart.py ................................F............... [ 25%]
........................................................................ [ 62%]
.......................................................................  [100%]

=================================== FAILURES ===================================
_ TestParseOptionsHeader.test_quoted_pairs_do_not_change_parameter_boundaries __

self = <tests.test_multipart.TestParseOptionsHeader testMethod=test_quoted_pairs_do_not_change_parameter_boundaries>

    def test_quoted_pairs_do_not_change_parameter_boundaries(self) -> None:
        _, p = parse_options_header(b'form-data; name="safe\\\\"; filename="x;name=role;z"')
>       self.assertEqual(p, {b"name": b"safe\\", b"filename": b"x;name=role;z"})
E       AssertionError: {b'name': b'role', b'z"': b''} != {b'name': b'safe\\', b'filename': b'x;name=role;z'}
E       - {b'name': b'role', b'z"': b''}
E       + {b'filename': b'x;name=role;z', b'name': b'safe\\'}

tests/test_multipart.py:368: AssertionError
=========================== short test summary info ============================
FAILED tests/test_multipart.py::TestParseOptionsHeader::test_quoted_pairs_do_not_change_parameter_boundaries - AssertionError: {b'name': b'role', b'z"': b''} != {b'name': b'safe\\', b'filename': b'x;name=role;z'}
- {b'name': b'role', b'z"': b''}
+ {b'filename': b'x;name=role;z', b'name': b'safe\\'}
======================== 1 failed, 190 passed in 1.53s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
