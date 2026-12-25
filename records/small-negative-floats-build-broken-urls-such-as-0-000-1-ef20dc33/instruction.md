# Small negative floats build broken URLs such as /0.000-1

The float converter rewrites exponent notation by hand and puts the minus sign after the padding zeros. `-0.00001` becomes `0.000-1` in the URL.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_routing.py
```

It ends with:

```text
name: str,
        kwargs: dict[str, t.Any],
        url: str | None,
        value: t.Any | None,
    ) -> None:
        """Test how a configured converter matches and builds.

        :param name: Name of the converter.
        :param kwargs: Arguments to pass to the converter.
        :param url: URL value to match into ``value``. If ``None``, test that
            building ``value`` fails.
        :param value: Value to build into ``url``. If ``None``, test that
            matching ``url`` fails.
        """
        kwargs_str = ", ".join(f"{k}={v}" for k, v in kwargs.items())
        url_map = r.Map([r.Rule(f"/<{name}({kwargs_str}):a>", endpoint="a")])
        bound_map = url_map.bind("a.test")
        path = f"/{url}"

        if url is not None:
            if value is not None:
                assert bound_map.match(path)[1]["a"] == value
            else:
                with pytest.raises(NotFound):
                    bound_map.match()

        if value is not None:
            if url is not None:
>               assert bound_map.build("a", {"a": value}) == path
E               AssertionError: assert '/0.000-1' == '/-0.00001'
E
E                 - /-0.00001
E                 ?  -     ^
E                 + /0.000-1
E                 ?       ^

tests/test_routing.py:927: AssertionError
=========================== short test summary info ============================
FAILED tests/test_routing.py::test_converter[float no exp small negative] - AssertionError: assert '/0.000-1' == '/-0.00001'

  - /-0.00001
  ?  -     ^
  + /0.000-1
  ?       ^
======================== 1 failed, 187 passed in 1.51s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
