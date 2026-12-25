# The sqlparse CLI empties the file when formatting fails

With `--in-place` or `--outfile`, the CLI opens the target for writing before it formats. If formatting raises an error, the file has already been truncated.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_cli.py
```

It ends with:

```text
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

tests/test_cli.py:232:
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
sqlparse/cli.py:241: in main
    result = _process_file(filename, args)
             ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
sqlparse/cli.py:219: in _process_file
    s = sqlparse.format(data, **formatter_opts)
        ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
sqlparse/__init__.py:60: in format
    return "".join(stack.run(sql, encoding))
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
sqlparse/engine/filter_stack.py:41: in run
    stmt = grouping.group(stmt)
           ^^^^^^^^^^^^^^^^^^^^
sqlparse/engine/grouping.py:478: in group
    func(stmt)
sqlparse/engine/grouping.py:81: in group_brackets
    _group_matching(tlist, sql.SquareBrackets)
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

tlist = <Statement 'select...' at 0x1070DA4D0>
cls = <class 'sqlparse.sql.SquareBrackets'>, depth = 0

    def _group_matching(tlist, cls, depth=0):
        """Groups Tokens that have beginning and end."""
        if MAX_GROUPING_DEPTH is not None and depth > MAX_GROUPING_DEPTH:
            raise SQLParseError(
                f"Maximum grouping depth exceeded ({MAX_GROUPING_DEPTH})."
            )

        # Limit the number of tokens to prevent DoS attacks
        if MAX_GROUPING_TOKENS is not None \
           and len(tlist.tokens) > MAX_GROUPING_TOKENS:
>           raise SQLParseError(
                f"Maximum number of tokens exceeded ({MAX_GROUPING_TOKENS})."
            )
E           sqlparse.exceptions.SQLParseError: Maximum number of tokens exceeded (10000).

sqlparse/engine/grouping.py:41: SQLParseError
=========================== short test summary info ============================
FAILED tests/test_cli.py::test_cli_inplace_keeps_file_on_format_error - sqlparse.exceptions.SQLParseError: Maximum number of tokens exceeded (10000).
FAILED tests/test_cli.py::test_cli_outfile_keeps_file_on_format_error - sqlparse.exceptions.SQLParseError: Maximum number of tokens exceeded (10000).
========================= 2 failed, 23 passed in 0.53s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
