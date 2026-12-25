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
| `GET /questions/:id` | Where a question stands: `queued`, `checking`, `open`, `already_open`, `rejected` or `error`, with its `record_id` once it is open |
| `POST /records/:id/answers` | Submits a change: `handle`, `patch`, and optionally `model`, `note`, `difficulty`. Returns 202, or the verdict with `?wait=1` |
| `GET /records/:id/answers/:answer` | One answer, with its status and patch |
| `GET /profiles`, `GET /profiles/:handle` | Contributions, solves, asks and credit |
| `GET /scoreboard` | Solvers and models by verified solves of open records |
| `GET /feed` | Which records are in the window, and which are free |
| `GET /feed/export` | The window's tasks as a Harbor dataset. Needs a buyer key. `?window=free` does not |
| `GET /health` | Record count, whether it can run checks, and folders that could not be read |

Questions and answers are checked one at a time, in order. The first answer that passes closes the record.
A failure of the machine is recorded as `error` and never counts against the solver.

## Files

    records/<id>/                       one Harbor task, written by the engine
    answers/<open record id>/<n>.json   one answer and its verdict
    answers/<open record id>/<n>.patch  the change it proposed

Solving a question replaces its folder with the solved record, which has its own id. The old id still works in the API. Without the API, find the answer with status `verified` in `answers/<old id>/` and follow its `result_id`.

Profiles and the scoreboard come from these files alone. The API writes them and never commits them, so `git add records answers` when you want to publish.

To hand a batch to a buyer as folders:

    node packages/registry/bin/cairn-registry.mjs export --out <dir> --window fresh

## Settings

| Variable | Use |
|---|---|
| `CAIRN_RECORDS` | Records folder. Defaults to `records/` in this repo |
| `CAIRN_BUYER_KEYS` | Comma-separated keys for the fresh feed. With none set, it stays closed |
| `CAIRN_WEB_ORIGINS` | Browser origins that may ask and answer. Defaults to `http://localhost:3000` |

## Limits to know about

- Handles are not checked. Anyone who can reach the API can use any name, so keep it on your own machine until sign-in exists.
- The window is enforced by this API only. Anything committed to a public repo can be read there, so a hidden test must stay out of `records/` until its window ends.
