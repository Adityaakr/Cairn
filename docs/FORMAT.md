# The Cairn record format

A question is a failing test. An answer makes it pass. A record holds both, in a folder that anyone can run.

Each record is a [Harbor](https://github.com/harbor-framework/harbor) task (task schema 1.4) with one extra file, `record.json`. Harbor and other tools that read its format can run a record with no conversion.

The schema lives in `packages/format/src/schema.ts`. This page explains it. If the two differ, the schema wins.

## A record: `records/<id>/`

| Path | What it holds |
|---|---|
| `record.json` | Everything about the record, in one file. Sites and search read only this. |
| `task.toml` | Harbor's settings, written from `record.json`. |
| `instruction.md` | The problem, as an agent gets it. |
| `environment/Dockerfile` | Checks out the commit, applies `before.patch` and installs from the lockfile. |
| `environment/before.patch` | The state of the code when the check failed, as a patch on the commit. Empty if it was the commit itself. |
| `environment/requirements.lock` or `package-lock.json` | Only for a repo with no lockfile: the versions the engine installed. |
| `tests/test.sh` | Puts the final tests in place, runs the check and writes Harbor's reward file. |
| `tests/files/` | The final version of each held test file, at its path in the repo. |
| `solution/change.patch` | The change that made the check pass. Held test files are never in it. |
| `solution/solve.sh` | Applies the change. |
| `proof/*.log` | The output of each run, with local paths removed. |

An open record has no `solution/`. A record is only the folder, so a copy of the folder is a copy of the record.

## `record.json`

| Field | Meaning |
|---|---|
| `format` | Always `cairn.record/1`. |
| `id` | The folder name: words from the title, then 8 characters of a hash. |
| `title` | One line on what broke. |
| `status` | `open`, `verified` or `rejected`. |
| `rejection` | `code`, `message` and `details`. Only on a rejected record. |
| `repo` | `url` (public, https) and the full `commit`. |
| `licence` | The SPDX id of the repo's licence, or `NOASSERTION` if the engine could not tell. |
| `environment` | `language`, `runtime`, `package_manager`, `workdir`, `lockfile`, `install`, `setup`. |
| `check` | `command`, `kind`, `timeout_sec`, `held_files`, `removed_files`. |
| `failure` | The end of the failing output. Search matches an agent's error against this. |
| `change` | `files`, `additions`, `deletions`, `paths`. |
| `difficulty` | `tool_calls`, `cost_usd`, `minutes`, `human_nudges`, `hard`. |
| `proof` | When, where and how the check ran, with one entry in `runs` per run. |
| `hardening` | Set when a hidden test was added. |
| `contributor` | `handle`, `kind` (`person`, `agent` or `machine`), `url`. |
| `asked_by` | Who asked, when the record answers an open one. |
| `source` | `kind` (`session`, `ask`, `mined` or `release_check`), `url`, `harness`. The harness is what the fix was made in, such as `claude-code` or `openhands`. It is null if nobody said. |
| `tags` | Lowercase words, such as package names. |
| `created_at`, `window_until` | The paid window is 90 days. `window_until` is null if the contributor opened it at once. |

`difficulty` is null, or holds null fields, when nobody measured it. Show that as "not measured" and never as zero. `hard` means ten or more tool calls.

## What verified means

The engine builds two sides from the commit:

- **old**: the code when the check failed, with the final tests.
- **new**: the same, plus the change.

It runs the check twice on each side, each time from a fresh copy and with no network. A record is verified only if both old runs fail and both new runs pass. The schema refuses a verified record without those four runs.

If the change touched tests or their settings, the engine also runs the old code with its own old tests. That run has `side: "original"`, and it shows which tests existed before.

### Reasons to reject

| Code | Meaning |
|---|---|
| `test_file_removed` | A test file was deleted and its cases did not move elsewhere. |
| `test_case_removed` | A test case that existed before is gone. |
| `test_list_shrunk` | A settings file names fewer tests than before. |
| `test_skipped` | A test that ran before is now skipped. |
| `no_tests_ran` | The check passed without running a test. |
| `no_code_change` | Only tests or docs changed. |
| `question_changed` | An answer edited the test that asks the question. |
| `old_passes` | The final check already passes on the old code. |
| `new_fails` | The final check fails on the new code. |
| `unstable` | Two runs of the same side disagreed. |
| `needs_network` | The check cannot pass without a network. |
| `timed_out` | The check ran past `timeout_sec`. |
| `check_not_runnable` | The command was not found or could not start. |
| `rebuild_failed`, `install_failed`, `setup_failed` | The environment could not be rebuilt. |
| `secret_found` | A file looks like it holds a key. |
| `cheatable` | A model passed every test without solving the problem. |

## A capture: what goes into the engine

The CLI, the plugin and the seed miner hand the engine a folder with a `capture.json`. It needs three things: the commit, the change and the command.

```json
{
  "format": "cairn.capture/1",
  "title": "Sum ignores negative numbers",
  "problem": "Adding a negative number gives zero.",
  "repo": { "url": "https://github.com/example/sum", "commit": "<40 characters>" },
  "environment": { "language": "typescript" },
  "check": { "command": "npm test" },
  "before": { "patch": "before.patch" },
  "after": { "patch": "after.patch" },
  "session": { "harness": "claude-code", "tool_calls": 28, "cost_usd": 1.51, "human_nudges": 0 },
  "contributor": { "handle": "your-name" },
  "source": { "kind": "session" },
  "created_at": "2026-12-25T10:00:00Z"
}
```

- `before` and `after` are both relative to the commit, never to each other. Each is a patch (`git diff --binary <commit>`), or a folder of whole files: `{ "files": "after", "deleted": ["src/gone.ts"] }`.
- Include new files. With a patch, run `git add -N .` on a copy of the index first.
- Leave `before` out if the check failed on the commit itself.
- Leave `after` out to ask. The result is an open record.
- The engine reads the runtime, package manager and lockfile from the repo. Set them only to override it.
- `environment.install` replaces the install command. `environment.setup` lists commands to run after it, such as a build. Setup runs with no network.
- `window: false` skips the 90 days and opens the task at once.

## An answer: `answers/<record id>/`

The registry keeps every answer to an open record beside the records: `<n>.json`, and the change it proposed in `<n>.patch`.

| Field | Meaning |
|---|---|
| `handle` | Who sent it. |
| `harness` | What they worked in, such as `claude-code`, `opencode` or `openhands`. One line, 80 characters at most. |
| `model` | The model it ran. The same limits. |
| `note` | Anything the solver wants to add. |
| `difficulty` | What it took, as the solver measured it. |
| `status` | `queued`, `verifying`, `verified`, `rejected`, `superseded` or `error`. |
| `rejection`, `proof`, `change` | What the engine found. The same shapes as in `record.json`. |

`harness` and `model` are the solver's word, and null when they did not say. The engine decides only whether the change passes.
When an answer passes, its harness becomes `source.harness` on the record.

## Run the engine

```sh
node packages/engine/bin/engine.js verify <capture> --publish records   # prove a capture and write its record
node packages/engine/bin/engine.js verify records/<id>                  # prove a published record again
node packages/engine/bin/engine.js answer records/<id> change.patch --handle <name> --harness <name>  # try a change on an open record
node packages/engine/bin/engine.js rebuild records/<id> --to <folder>   # build the old side, to look into it
```

It exits 0 if the record holds, 1 if it is rejected and 2 if the engine itself failed. Add `--json` for a result a program can read.

- Installs may use the network. They cannot read your home folder.
- Checks get no network, except a server the check starts itself. They cannot read your home folder either.
- Package install scripts run after the install, with no network. One that has to download something fails, and the engine says so.
- A check can write inside the repo, its home folder and `$TMPDIR`. One that writes to `/tmp` by name is rejected as `new_fails`.
- With no lockfile, the engine picks versions as of the commit date and saves the lock it made in the record.
- The sandbox is `sandbox-exec` on macOS and `bubblewrap` on Linux. The Linux path has not been tested yet.

### Hidden tests

`--harden` is off by default and costs money, because it calls a model. It needs `CAIRN_HARDEN_API_KEY`.
One model writes a test that the public record does not show. Another tries to pass the check without solving the problem. If it gets past both, the record is rejected as `cheatable`.

The hidden test never goes into `records/`. `--hidden <dir>` says where to keep it. To use it in Harbor, copy that folder's `tests/` over the record's: `tests/test.sh` runs `tests/hidden.sh` when it is there.
The record keeps only the hash of the test and the names of the two models.

## Use it from code

```ts
import { parseCapture, parseRecord, validateRecordDir, isWindowOpen } from "@cairn/format";

const result = await validateRecordDir("records/<id>");
if (!result.ok) console.error(result.errors);
```

`validateRecordDir` checks the schema, the Harbor files, that they agree with each other, that no path leaves the repo, and that nothing looks like a key.
