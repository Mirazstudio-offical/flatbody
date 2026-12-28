#!/usr/bin/env bash
# SPDX-License-Identifier: PolyForm-Strict-1.0.0
# Rebuilds the 1920x1080 60fps Ultra crash & destruction trailer from committed HEAD.
set -euo pipefail

SRC=$(cd "$(dirname "$0")" && pwd)
export REPO=$(git -C "$SRC" rev-parse --show-toplevel)
export WORK=${WORK:-$(mktemp -d)}
export PORT=${PORT:-3112}
export NODE_PATH=${NODE_PATH:-$REPO/node_modules}
mkdir -p "$WORK/app" "$WORK/font" "$WORK/final"

git -C "$REPO" archive HEAD | tar -x -C "$WORK/app"
ln -sfn "$REPO/node_modules" "$WORK/app/node_modules"
python3 "$SRC/hook.py" "$WORK/app/src/App.tsx"

# Download Oswald font if npm registry is reachable (compose.cjs falls back gracefully if offline)
(cd "$WORK/font" && npm pack @fontsource/oswald@5 --silent >/dev/null 2>&1 && tar xzf ./*.tgz) || true

(cd "$WORK/app" && DISABLE_HMR=true PORT="$PORT" NODE_ENV=development exec "$REPO/node_modules/.bin/tsx" server.ts >"$WORK/server.log" 2>&1) &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
for _ in $(seq 90); do curl -sf "http://localhost:$PORT" >/dev/null && break; sleep 1; done

node "$SRC/shoot.cjs" grid barrier tbone guardrail pileup bus
node "$SRC/shoot.cjs" grid barrier_mesh
node "$SRC/shoot.cjs" grid bus_mesh
node "$SRC/shoot.cjs" rail
node "$SRC/compose.cjs"
node "$SRC/audio.mjs"

ffmpeg -v error -y -framerate 60 -i "$WORK/out/%04d.jpg" -i "$WORK/mix.wav" \
  -vf "eq=contrast=1.06:saturation=1.08" \
  -c:v libx264 -preset medium -crf 19 -pix_fmt yuv420p \
  -af loudnorm=I=-14:TP=-1.5 -ar 48000 -ac 2 -c:a aac -b:a 192k \
  -movflags +faststart -shortest "$WORK/final/flatbody-crashes-16x9-60fps.mp4"

echo "Done: $WORK/final/flatbody-crashes-16x9-60fps.mp4"
