---
description: Stuck? Post the failing test for anyone to solve
argument-hint: "[the failing command]"
allowed-tools: Bash(cairn ask:*), Bash(cairn find:*)
---

Help the person post a failing check as an open record.

1. The failing command: $ARGUMENTS
   If that is empty, use the check that is failing in this session.
2. First look for an existing answer: `cairn find "<the main error line>"`. If a match fits, show it and stop here.
3. Run `cairn ask --title "<what is broken, in one line>" -- <the failing command>`. It runs the check, then prints a preview and an approval code. It sends nothing.
4. Show the person the preview exactly as printed and ask whether to post it. The record is public, so only a clear yes from the person counts.
5. On a yes, run the `cairn ask --approve <code>` line it printed. On anything else, stop.
