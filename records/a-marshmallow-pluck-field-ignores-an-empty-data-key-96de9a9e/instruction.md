# A marshmallow Pluck field ignores an empty data_key

`Pluck` reads `data_key or field_name`, so an empty string, which is a valid key, falls back to the field name and loading fails with `Unknown field.`

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_fields.py
```

It ends with:

```text
self._invoke_schema_validators(
                    error_store=error_store,
                    pass_collection=True,
                    data=result,
                    original_data=data,
                    many=many,
                    partial=partial,
                    unknown=unknown,
                    field_errors=field_errors,
                )
                self._invoke_schema_validators(
                    error_store=error_store,
                    pass_collection=False,
                    data=result,
                    original_data=data,
                    many=many,
                    partial=partial,
                    unknown=unknown,
                    field_errors=field_errors,
                )
            errors = error_store.errors
            # Run post processors
            if not errors and postprocess and self._hooks[POST_LOAD]:
                try:
                    result = self._invoke_load_processors(
                        POST_LOAD,
                        result,
                        many=many,
                        original_data=data,
                        partial=partial,
                        unknown=unknown,
                    )
                except ValidationError as err:
                    errors = err.normalized_messages()
        if errors:
            exc = ValidationError(errors, data=data, valid_data=result)
            self.handle_error(exc, data, many=many, partial=partial)
>           raise exc
E           marshmallow.exceptions.ValidationError: {'child': {0: {'value': ['Unknown field.']}, 1: {'value': ['Unknown field.']}}}

src/marshmallow/schema.py:942: ValidationError
=========================== short test summary info ============================
FAILED tests/test_fields.py::TestPluckFiekd::test_pluck_empty_data_key[False] - marshmallow.exceptions.ValidationError: {'child': {'value': ['Unknown field.']}}
FAILED tests/test_fields.py::TestPluckFiekd::test_pluck_empty_data_key[True] - marshmallow.exceptions.ValidationError: {'child': {0: {'value': ['Unknown field.']}, 1: {'value': ['Unknown field.']}}}
======================== 2 failed, 108 passed in 0.10s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
