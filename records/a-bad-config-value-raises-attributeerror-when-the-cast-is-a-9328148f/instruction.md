# A bad config value raises AttributeError when the cast is a partial

The error message uses `cast.__name__`. A `functools.partial` has no such attribute, so the helpful `ValueError` is replaced by an `AttributeError`.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_config.py
```

It ends with:

```text
During handling of the above exception, another exception occurred:

    def test_config_cast_without_name() -> None:
        config = Config(environ={"INVALID": "not-hex"})

        with pytest.raises(ValueError, match="Config 'INVALID' has value 'not-hex'. Not a valid partial."):
>           config("INVALID", cast=partial(int, base=16))

tests/test_config.py:109:
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
starlette/config.py:92: in __call__
    return self.get(key, cast, default)
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^
starlette/config.py:103: in get
    return self._perform_cast(key, value, cast)
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

self = <starlette.config.Config object at 0x10b06d7f0>, key = 'INVALID'
value = 'not-hex', cast = functools.partial(<class 'int'>, base=16)

    def _perform_cast(
        self,
        key: str,
        value: Any,
        cast: Callable[[Any], Any] | None = None,
    ) -> Any:
        if cast is None or value is None:
            return value
        elif cast is bool and isinstance(value, str):
            mapping = {"true": True, "1": True, "false": False, "0": False}
            value = value.lower()
            if value not in mapping:
                raise ValueError(f"Config '{key}' has value '{value}'. Not a valid bool.")
            return mapping[value]
        try:
            return cast(value)
        except (TypeError, ValueError):
>           raise ValueError(f"Config '{key}' has value '{value}'. Not a valid {cast.__name__}.")
                                                                                ^^^^^^^^^^^^^
E           AttributeError: 'functools.partial' object has no attribute '__name__'. Did you mean: '__ne__'?

starlette/config.py:142: AttributeError
========================= 1 failed, 7 passed in 0.28s ==========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
