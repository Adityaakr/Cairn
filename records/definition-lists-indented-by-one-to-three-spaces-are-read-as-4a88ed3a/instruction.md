# Definition lists indented by one to three spaces are read as paragraphs

Markdown blocks may be indented by up to three spaces. The definition list pattern only accepts a colon at the very start of the line.

The repo is in `/app`. This check fails when run from `/app`:

```sh
python -m pytest tests/test_def_list.py
```

It ends with:

```text
[
        {
  -         'type': 'def_list',
  +         'type': 'paragraph',
            'children': [
                {
  -                 'type': 'def_list_head',
  -                 'children': [
  -                     {
  -                         'type': 'text',
  ? --------
  +                 'type': 'text',
  -                         'raw': 'Term',
  ? --------
  +                 'raw': 'Term',
  -                     },
  -                 ],
                },
                {
  +                 'type': 'softbreak',
  +             },
  +             {
  -                 'type': 'def_list_item',
  ?                          ----------  ^
  +                 'type': 'text',
  ?                            ^^
  -                 'children': [
  -                     {
  -                         'type': 'block_text',
  -                         'children': [
  -                             {
  -                                 'type': 'text',
  -                                 'raw': 'definition',
  ? ----------------
  +                 'raw': ': definition',
  ?                         ++
  -                             },
  -                         ],
  -                     },
  -                 ],
                },
            ],
        },
    ]
======================== 30 failed, 12 passed in 0.13s =========================
```

Change the code so the check passes. Do not remove, skip or weaken any test. The check runs with no network.
