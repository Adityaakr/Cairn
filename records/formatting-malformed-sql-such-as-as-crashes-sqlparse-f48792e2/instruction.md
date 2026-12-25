# Formatting malformed SQL such as ( as ) crashes sqlparse

Grouping can take the closing bracket of a parenthesis as an operand. The bracket moves into another group, and the formatter fails with an `IndexError` or `ValueError`.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_regressions.py
```

It ends with:

```text
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

tests/test_regressions.py:529:
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
sqlparse/__init__.py:60: in format
    return "".join(stack.run(sql, encoding))
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
sqlparse/engine/filter_stack.py:44: in run
    filter_.process(stmt)
sqlparse/filters/aligned_indent.py:135: in process
    self._process(stmt)
sqlparse/filters/aligned_indent.py:132: in _process
    func(tlist)
sqlparse/filters/aligned_indent.py:47: in _process_statement
    self._process(sql.TokenList(tlist.tokens))
sqlparse/filters/aligned_indent.py:132: in _process
    func(tlist)
sqlparse/filters/aligned_indent.py:127: in _process_default
    self._process(sgroup)
sqlparse/filters/aligned_indent.py:132: in _process
    func(tlist)
sqlparse/filters/aligned_indent.py:84: in _process_case
    tlist.insert_before(stmt, self.nl(offset_ - len(str(stmt))))
sqlparse/sql.py:348: in insert_before
    where = self.token_index(where)
            ^^^^^^^^^^^^^^^^^^^^^^^
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _

self = <Case 'case w...' at 0x10B41A650>, token = None, start = 0

    def token_index(self, token, start=0):
        """Return list index of token."""
        start = start if isinstance(start, int) else self.token_index(start)
>       return start + self.tokens[start:].index(token)
                       ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
E       ValueError: None is not in list

sqlparse/sql.py:313: ValueError
=========================== short test summary info ============================
FAILED tests/test_regressions.py::test_format_malformed_input_does_not_crash[( as )-options0] - IndexError: list index out of range
FAILED tests/test_regressions.py::test_format_malformed_input_does_not_crash[( as )-options1] - IndexError: list index out of range
FAILED tests/test_regressions.py::test_format_malformed_input_does_not_crash[( :: )-options2] - IndexError: list index out of range
FAILED tests/test_regressions.py::test_format_malformed_input_does_not_crash[case , end-options3] - ValueError: None is not in list
FAILED tests/test_regressions.py::test_format_malformed_input_does_not_crash[case when a then begin b end else c end-options4] - ValueError: None is not in list
=================== 5 failed, 93 passed, 1 xpassed in 0.37s ====================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
