#!/bin/bash
# Holds the test still: the final version of every test file replaces whatever is in the repo.
mkdir -p /logs/verifier
echo 0 > /logs/verifier/reward.txt
if [ -d /tests/files ]; then cp -R /tests/files/. /app/; fi
cd '/app' || exit 1
bash -c 'npx vitest run test/_regexp-cases.ts test/bench/bundle.test.ts test/regexp-to-route.test.ts test/route-node-keys.test.ts test/router.test.ts test/wpt.test.ts' || exit 0
# Buyers get a hidden test during the paid window. It joins this folder when the window opens.
if [ -f /tests/hidden.sh ]; then bash /tests/hidden.sh || exit 0; fi
echo 1 > /logs/verifier/reward.txt
