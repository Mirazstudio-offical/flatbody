#!/usr/bin/env bash
# SPDX-License-Identifier: PolyForm-Strict-1.0.0
# Пересобирает public/cover.jpg и public/og.jpg из закоммиченного кода игры (HEAD). См. ../../README.md.
set -euo pipefail
SRC=$(cd "$(dirname "$0")" && pwd)
export REPO=$(git -C "$SRC" rev-parse --show-toplevel)
export WORK=${WORK:-$(mktemp -d)}
export PORT=${PORT:-3111}
export NODE_PATH=${NODE_PATH:-$(npm root -g)}
mkdir -p "$WORK/app"
git -C "$REPO" archive HEAD | tar -x -C "$WORK/app"
ln -sfn "$REPO/node_modules" "$WORK/app/node_modules"
python3 "$SRC/../../flatbody-launch/src/hook.py" "$WORK/app/src/App.tsx"
(cd "$WORK/app" && NODE_ENV=development exec "$REPO/node_modules/.bin/tsx" server.ts >"$WORK/server.log" 2>&1) &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
for _ in $(seq 60); do curl -sf "http://localhost:$PORT" >/dev/null && break; sleep 1; done
node "$SRC/shoot.cjs"
echo "Done: $REPO/public/cover.jpg, $REPO/public/og.jpg (кадр: $WORK/crash.png)"
