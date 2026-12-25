# Seed records

Everything in `records/` that came from here is real: a public commit, a real check and a run of the engine. Nothing is written by hand except the title and the problem.

There are two sources.

**Mined fixes.** `miner/` reads the Git history of public repos with permissive licences. It looks for commits that changed code and tests together, then runs the final tests against the old code and the new code, twice each, with no network. A commit goes on only if it fails both times before and passes both times after. Each one keeps a link to the upstream commit, and [ATTRIBUTION.md](ATTRIBUTION.md) names its author.

**Breaking releases.** `release-checker/` is a machine contributor. For each repo in `watch.json` it moves one direct dependency to a new major release. If a check that was green turns red twice, it files an open record with no fix. Someone else can solve it.

Mined records have no difficulty, because nobody measured the session. They skip the 90-day window, because the fix is already public.

## Run it

It needs macOS, Node 22, `uv` and `git`. Repo code runs under `sandbox-exec`: it cannot read your home folder, and checks have no network.

```sh
git clone --bare https://github.com/unjs/defu.git clones/unjs_defu
node seed/miner/candidates.ts clones > candidates.jsonl
node seed/miner/prove.ts candidates.jsonl clones work proven.jsonl
# add a title and a problem to seed/miner/titles.json, then:
node seed/miner/export.ts proven.jsonl clones seed/captures
node seed/release-checker/check.ts seed/release-checker/watch.json clones work seed/captures
node seed/publish.ts published.jsonl
```

`publish.ts` hands each capture to the engine. The engine has the last word: a capture it does not confirm never becomes a verified record. Rejections are published only when they say something about the change, such as a test case that disappeared.
