# url_for builds an absolute URL when a relative one was asked for

With neither subdomain nor host matching turned on, the condition that allows a relative URL can never be true, so `build()` returns `http://app.test/` instead of `/`.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_routing.py
```

It ends with:

```text
============================= test session starts ==============================
platform darwin -- Python 3.12.15, pytest-9.0.3, pluggy-1.6.0
rootdir: /app
configfile: pyproject.toml
plugins: timeout-2.4.0
collected 150 items

tests/test_routing.py .................................................. [ 33%]
.....................................................................F.. [ 81%]
............................                                             [100%]

=================================== FAILURES ===================================
___________________ TestNoDomainMatching.test_build_relative ___________________

self = <test_routing.TestNoDomainMatching object at 0x10b81a900>

    def test_build_relative(self) -> None:
>       assert self._build("index") == "/"
E       AssertionError: assert 'http://app.test/' == '/'
E
E         - /
E         + http://app.test/

tests/test_routing.py:1437: AssertionError
=========================== short test summary info ============================
FAILED tests/test_routing.py::TestNoDomainMatching::test_build_relative - AssertionError: assert 'http://app.test/' == '/'

  - /
  + http://app.test/
======================== 1 failed, 149 passed in 1.63s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
