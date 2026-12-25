# Cairn registry

Reads the folders in `records/`, indexes them, and serves them over HTTP on port 8787.
Cards and records use the field names in [`docs/FORMAT.md`](../../docs/FORMAT.md), plus `repo_name`, `in_window` and `answer_count`.

    pnpm --filter @cairn/registry start

| Route | What it returns |
|---|---|
| `GET /records` | Cards, newest first. Filters: `status`, `language`, `repo`, `handle`, `limit`, `offset` |
| `GET /records/:id` | `record.json`, plus `instruction`, `change_patch`, `answers`, and which `files` are public or `withheld` |
| `GET /records/:id/task` | Every file of the runnable task. Needs a buyer key inside the 90-day window |
| `GET /search?q=` | Matches on error text, check, repo, language. Same filters, plus `matched` and `coverage` |
| `POST /ask` | Sends a question: `title`, `repo`, `commit`, `check`, `language`, `handle`, and optionally `problem`, `before` (a diff on the commit), `workdir`, `runtime`, `package_manager`, `install`, `setup`, `tags`. The engine first makes sure the check fails, so this returns 202 and a question id, or the outcome with `?wait=1` |
| `POST /records` | Shares a fix: `{ "capture": <cairn.capture/1>, "files": { "before.patch"?, "after.patch" } }`. The engine verifies it. With no `after` it opens a question, like `POST /ask`. Returns the same 202 and shape as `/ask` |
| `GET /questions/:id` | Where something you sent stands: `queued` or `checking`, then `open` or `already_open` for a question, `verified` or `already_shared` for a fix, or `rejected` or `error`. Also `record_id`, `rejection` and `error` |
| `POST /records/:id/answers` | Submits a change: `handle`, `patch`, and optionally `harness` (what the solver worked in, such as `claude-code` or `openhands`), `model`, `note`, `difficulty`. Returns 202, or the verdict with `?wait=1` |
| `GET /records/:id/answers/:answer` | One answer, with its status and patch |
| `GET /profiles`, `GET /profiles/:handle` | Contributions, solves, asks and credit |
| `GET /scoreboard` | Verified solves of open records, ranked four ways: `solvers`, `harnesses`, `models`, and `agents`, which is each harness with each model. The verdicts are the engine's. Harness and model are the solver's word, so an answer that leaves one out is missing from the lists that need it |
| `GET /feed` | Which records are in the window, and which are free |
| `GET /feed/export` | The window's tasks as a Harbor dataset. Needs a buyer key. `?window=free` does not |
| `GET /health` | Record count, whether it can run checks, and folders that could not be read |

Questions and answers are checked one at a time, in order. The first answer that passes closes the record.
A failure of the machine is recorded as `error` and never counts against the solver.

### Sharing

- `capture.before` and `capture.after` must be null or name `before.patch` and `after.patch`. Send exactly the files the capture names.
- An empty `after.patch` means the fix was to go back to the commit.
- `source.kind` is `session` with a fix and `ask` without one. Mined and machine-filed records come in through Git.
- Asking, sharing and answering return 503 when the registry has no engine. `pnpm install` builds it, and `GET /health` says whether it loaded.
- The registry never adds a hidden test itself, because that calls a paid model.

## Files

    records/<id>/                       one Harbor task, written by the engine
    answers/<record id>/<n>.json        one answer and its verdict
    answers/<record id>/<n>.patch       the change it proposed

Solving a question replaces its folder with the verified record, under the same id.

Profiles and the scoreboard come from these files alone. The API writes them and never commits them, so `git add records answers` when you want to publish.

To hand a batch to a buyer as folders:

    node packages/registry/bin/cairn-registry.mjs export --out <dir> --window fresh

## Settings

| Variable | Use |
|---|---|
| `CAIRN_RECORDS` | Records folder. Defaults to `records/` in this repo |
| `CAIRN_HIDDEN` | Folder of hidden tests, `<id>/` for each record, from the engine's `--hidden`. Buyers get them with the task, and everyone does once the window ends |
| `CAIRN_BUYER_KEYS` | Comma-separated keys for the fresh feed. With none set, it stays closed |
| `CAIRN_WEB_ORIGINS` | Browser origins that may ask and answer. Defaults to `http://localhost:3000` |

## Limits to know about

- Handles are not checked. Anyone who can reach the API can use any name, so keep it on your own machine until sign-in exists.
- The window is enforced by this API only. Anything committed to a public repo can be read there, so a hidden test must stay out of `records/` until its window ends. Keep it in `CAIRN_HIDDEN`, outside the repo.
