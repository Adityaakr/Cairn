---
description: Share the fix Cairn just caught, after you approve the exact change
argument-hint: "[what broke, in one line]"
allowed-tools: Bash(cairn share:*), Bash(cairn status:*)
---

Help the person share the last fix Cairn caught on this machine.

1. You need one line on what broke. Use this if it is not empty: $ARGUMENTS
   Otherwise write one from this session. Describe the problem, not the fix, and leave out names, paths and anything private.
2. Run `cairn share --title "<that line>"`. It prints a preview and an approval code. It sends nothing.
   If it asks for a handle, ask the person which name to credit and add `--handle <name>`.
3. Show the person the commit, the command and the whole change, exactly as printed. Point out anything marked `stop` or `look`.
4. Ask whether to publish exactly that. The record is public, so only a clear yes from the person counts.
5. On a yes, run the `cairn share --approve <code>` line it printed. On anything else, stop. Nothing has been sent.

Never add `--allow` or `--open` unless the person asks for it.
