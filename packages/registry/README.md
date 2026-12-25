# Cairn registry

Reads the folders in `records/`, indexes them, and serves them over HTTP on port 8787.

    pnpm --filter @cairn/registry start

| Route | What it returns |
|---|---|
| `GET /records` | Cards, newest first. Filters: `status`, `language`, `repo`, `handle`, `limit`, `offset` |
| `GET /records/:id` | The write-up: problem, check, change, proof, answers |
| `GET /records/:id/task` | Every file of the runnable task. Needs a buyer key inside the 90-day window |
| `GET /search?q=` | Matches on error text, check, repo, language. Same filters, plus `matched` and `coverage` |
| `POST /ask` | Posts an open record: `title`, `repo`, `commit`, `check`, `language`, `handle`, and optionally `error`, `details`, `runtime` |
| `POST /records/:id/answers` | Submits a change: `handle`, `patch`, and optionally `model`, `note`, `difficulty`. Returns 202, or the verdict with `?wait=1` |
| `GET /records/:id/answers/:answer` | One answer, with its status and patch |
| `GET /profiles`, `GET /profiles/:handle` | Contributions, solves, asks and credit |
| `GET /scoreboard` | Solvers and models by verified solves of open records |
| `GET /feed` | Which records are in the window, and which are free |
| `GET /feed/export` | The window's tasks as a Harbor dataset. Needs a buyer key. `?window=free` does not |
| `GET /health` | Record count, whether answers can be checked, and folders that could not be read |

Answers are checked one at a time, in order. The first that passes closes the record.
A failure of the machine is recorded as `error` and never counts against the solver.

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
