# Hard line breaks in tight lists leak a <linebreak> marker into ReST output

The ReST renderer turns hard breaks into line blocks for paragraphs but not for tight list items. The internal `<linebreak>` placeholder ends up in the rendered text.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_renderers.py
```

It ends with:

```text
self = <tests.test_renderers.TestRSTRendererLineBreaks testMethod=test_tight_list_hard_breaks>

    def test_tight_list_hard_breaks(self):
        render = create_markdown(renderer=RSTRenderer())
        for text, expected in (
            ("- first  \n  second\n", "- | first\n  | second\n"),
            ("1. first\\\n   second\n", "1. | first\n   | second\n"),
        ):
            with self.subTest(text=text):
>               self.assertEqual(render(text), expected)
E               AssertionError: '- first<linebreak>second\n' != '- | first\n  | second\n'
E               - - first<linebreak>second
E               + - | first
E               +   | second

tests/test_renderers.py:30: AssertionError
_ TestRSTRendererLineBreaks.test_tight_list_hard_breaks (text='1. first\\\n   second\n') _

self = <tests.test_renderers.TestRSTRendererLineBreaks testMethod=test_tight_list_hard_breaks>

    def test_tight_list_hard_breaks(self):
        render = create_markdown(renderer=RSTRenderer())
        for text, expected in (
            ("- first  \n  second\n", "- | first\n  | second\n"),
            ("1. first\\\n   second\n", "1. | first\n   | second\n"),
        ):
            with self.subTest(text=text):
>               self.assertEqual(render(text), expected)
E               AssertionError: '1. first<linebreak>second\n' != '1. | first\n   | second\n'
E               - 1. first<linebreak>second
E               + 1. | first
E               +    | second

tests/test_renderers.py:30: AssertionError
=========================== short test summary info ============================
SUBFAILED(text='- first  \n  second\n') tests/test_renderers.py::TestRSTRendererLineBreaks::test_tight_list_hard_breaks - AssertionError: '- first<linebreak>second\n' != '- | first\n  | second\n'
- - first<linebreak>second
+ - | first
+   | second
SUBFAILED(text='1. first\\\n   second\n') tests/test_renderers.py::TestRSTRendererLineBreaks::test_tight_list_hard_breaks - AssertionError: '1. first<linebreak>second\n' != '1. | first\n   | second\n'
- 1. first<linebreak>second
+ 1. | first
+    | second
========================= 2 failed, 71 passed in 0.15s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
