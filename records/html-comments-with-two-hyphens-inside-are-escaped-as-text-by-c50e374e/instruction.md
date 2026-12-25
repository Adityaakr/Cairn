# HTML comments with two hyphens inside are escaped as text by mistune

CommonMark ends an inline comment at the first `-->` and allows `--` before it. The pattern refuses any double hyphen, so a valid comment is printed as text.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_commonmark.py
```

It ends with:

```text
self = <tests.test_commonmark.TestCommonMark testMethod=test_raw_html_626>

    def method(self: "BaseTestCase") -> None:
>       self.assert_case(n, text, html)

tests/__init__.py:13:
_ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _
tests/test_commonmark.py:12: in assert_case
    self.assertEqual(normalize_html(result), normalize_html(html))
E   AssertionError: '<p>foo &lt;!--&gt; foo --&gt;</p><p>foo &lt;!-- foo---&gt;</p>' != '<p>foo <!--> foo --&gt;</p><p>foo <!-- foo---></p>'
E   - <p>foo &lt;!--&gt; foo --&gt;</p><p>foo &lt;!-- foo---&gt;</p>
E   ?        ^^^^   ^^^^                      ^^^^          ^^^^
E   + <p>foo <!--> foo --&gt;</p><p>foo <!-- foo---></p>
E   ?        ^   ^                      ^          ^
=========================== short test summary info ============================
SUBFAILED(text='foo <!-- this is a --\ncomment - with hyphens -->\n') tests/test_commonmark.py::TestCommonMark::test_commonmark_0312_inline_html_comments - AssertionError: '<p>foo &lt;!-- this is a --\ncomment - with hyphens --&gt;</p>\n' != '<p>foo <!-- this is a --\ncomment - with hyphens --></p>\n'
- <p>foo &lt;!-- this is a --
?        ^^^^
+ <p>foo <!-- this is a --
?        ^
- comment - with hyphens --&gt;</p>
?                          ^^^^
+ comment - with hyphens --></p>
?                          ^
SUBFAILED(text='foo <!--> foo -->\n\nfoo <!---> foo -->\n') tests/test_commonmark.py::TestCommonMark::test_commonmark_0312_inline_html_comments - AssertionError: '<p>foo &lt;!--&gt; foo --&gt;</p>\n<p>foo &lt;!---&gt; foo --&gt;</p>\n' != '<p>foo <!--> foo --&gt;</p>\n<p>foo <!---> foo --&gt;</p>\n'
- <p>foo &lt;!--&gt; foo --&gt;</p>
?        ^^^^   ^^^^
+ <p>foo <!--> foo --&gt;</p>
?        ^   ^
- <p>foo &lt;!---&gt; foo --&gt;</p>
?        ^^^^    ^^^^
+ <p>foo <!---> foo --&gt;</p>
?        ^    ^
FAILED tests/test_commonmark.py::TestCommonMark::test_raw_html_625 - AssertionError: '<p>foo &lt;!-- not a comment -- two hyphens --&gt;</p>' != '<p>foo <!-- not a comment -- two hyphens --></p>'
- <p>foo &lt;!-- not a comment -- two hyphens --&gt;</p>
?        ^^^^                                   ^^^^
+ <p>foo <!-- not a comment -- two hyphens --></p>
?        ^                                   ^
FAILED tests/test_commonmark.py::TestCommonMark::test_raw_html_626 - AssertionError: '<p>foo &lt;!--&gt; foo --&gt;</p><p>foo &lt;!-- foo---&gt;</p>' != '<p>foo <!--> foo --&gt;</p><p>foo <!-- foo---></p>'
- <p>foo &lt;!--&gt; foo --&gt;</p><p>foo &lt;!-- foo---&gt;</p>
?        ^^^^   ^^^^                      ^^^^          ^^^^
+ <p>foo <!--> foo --&gt;</p><p>foo <!-- foo---></p>
?        ^   ^                      ^          ^
======================== 4 failed, 651 passed in 0.37s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
