# Spaces after a multipart boundary merge two form fields into one

RFC 2046 allows spaces and tabs between a boundary and its line break. The parser treats such a line as data, so the next field ends up inside the value of the one before it.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_multipart.py
```

It ends with:

```text
for e in param["result"]["expected"]:
            # Get our type and name.
            type = e["type"]
            name = e["name"].encode("latin-1")

            if type == "field":
>               self.assert_field(name, e["data"])

tests/test_multipart.py:1044:
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
tests/test_multipart.py:1000: in assert_field
    self.assertEqual(value, found.value)
E   AssertionError: b'first' != b'first\r\n------boundary \t \r\nContent-Disposi[35 chars]cond'
_______ TestFormParser.test_multipart_boundary_padding_without_crlf__brx _______

self = <tests.test_multipart.TestFormParser testMethod=test_multipart_boundary_padding_without_crlf__brx>
rest = b'\rx'

    @parametrize("rest", [b"x", b"\rx"])
    def test_multipart_boundary_padding_without_crlf(self, rest: bytes) -> None:
        self.make("poc")
>       with self.assertRaisesRegex(MultipartParseError, "after boundary padding"):
             ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
E       AssertionError: MultipartParseError not raised

tests/test_multipart.py:1364: AssertionError
_______ TestFormParser.test_multipart_boundary_padding_without_crlf__bx ________

self = <tests.test_multipart.TestFormParser testMethod=test_multipart_boundary_padding_without_crlf__bx>
rest = b'x'

    @parametrize("rest", [b"x", b"\rx"])
    def test_multipart_boundary_padding_without_crlf(self, rest: bytes) -> None:
        self.make("poc")
>       with self.assertRaisesRegex(MultipartParseError, "after boundary padding"):
             ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
E       AssertionError: MultipartParseError not raised

tests/test_multipart.py:1364: AssertionError
=========================== short test summary info ============================
FAILED tests/test_multipart.py::TestFormParser::test_feed_single_bytes__nameboundarypaddingtestbboundaryrnContentDispositionformdatanamearnrnfirstrnboundarytrnContentDispositionformdatanamebrnrnsecondrnboundaryrnresultboundaryboundaryexpectednameatypefielddatabfirstnamebtypefielddatabsecond - AssertionError: b'first' != b'first\r\n------boundary \t \r\nContent-Disposi[35 chars]cond'
FAILED tests/test_multipart.py::TestFormParser::test_http__nameboundarypaddingtestbboundaryrnContentDispositionformdatanamearnrnfirstrnboundarytrnContentDispositionformdatanamebrnrnsecondrnboundaryrnresultboundaryboundaryexpectednameatypefielddatabfirstnamebtypefielddatabsecond - AssertionError: b'first' != b'first\r\n------boundary \t \r\nContent-Disposi[35 chars]cond'
FAILED tests/test_multipart.py::TestFormParser::test_multipart_boundary_padding_without_crlf__brx - AssertionError: MultipartParseError not raised
FAILED tests/test_multipart.py::TestFormParser::test_multipart_boundary_padding_without_crlf__bx - AssertionError: MultipartParseError not raised
======================== 4 failed, 168 passed in 3.30s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
