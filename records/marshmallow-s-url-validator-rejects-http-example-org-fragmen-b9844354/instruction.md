# marshmallow's URL validator rejects http://example.org#fragment

After the host, the pattern allows a slash or a question mark but not a hash. A URL with a fragment and no path is refused as `Not a valid URL.`

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_validate.py
```

It ends with:

```text
def test_url_relative_only_valid(valid_url):
        validator = validate.URL(relative=True, absolute=False)
>       assert validator(valid_url) == valid_url
               ^^^^^^^^^^^^^^^^^^^^

tests/test_validate.py:135:
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

self = <URL(relative=True, absolute=False, error='Not a valid URL.')>
value = '#frag'

    def __call__(self, value: str) -> str:
        message = self._format_error(value)
        if not value:
            raise ValidationError(message)

        # Check first if the scheme is valid
        scheme = None
        if "://" in value:
            scheme = value.split("://", maxsplit=1)[0].lower()
            if scheme not in self.schemes:
                raise ValidationError(message)

        regex = self._regex(
            relative=self.relative, absolute=self.absolute, require_tld=self.require_tld
        )

        # Hostname is optional for file URLS. If absent it means `localhost`.
        # Fill it in for the validation if needed
        if scheme == "file" and value.lower().startswith("file:///"):
            matched = regex.search("file://localhost/" + value[8:])
        else:
            matched = regex.search(value)

        if not matched:
>           raise ValidationError(message)
E           marshmallow.exceptions.ValidationError: Not a valid URL.

src/marshmallow/validate.py:242: ValidationError
=========================== short test summary info ============================
FAILED tests/test_validate.py::test_url_absolute_valid[http://example.org#fragment] - marshmallow.exceptions.ValidationError: Not a valid URL.
FAILED tests/test_validate.py::test_url_absolute_valid[http://user@example.com#fragment] - marshmallow.exceptions.ValidationError: Not a valid URL.
FAILED tests/test_validate.py::test_url_relative_valid[#frag] - marshmallow.exceptions.ValidationError: Not a valid URL.
FAILED tests/test_validate.py::test_url_relative_only_valid[#frag] - marshmallow.exceptions.ValidationError: Not a valid URL.
======================== 4 failed, 217 passed in 0.44s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
