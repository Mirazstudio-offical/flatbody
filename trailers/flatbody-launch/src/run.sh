#!/usr/bin/env bash
# SPDX-License-Identifier: PolyForm-Strict-1.0.0
# Rebuilds the 16:9 and 9:16 trailers from the committed code (HEAD). See ../../README.md.
set -euo pipefail
SRC=$(cd "$(dirname "$0")" && pwd)
export REPO=$(git -C "$SRC" rev-parse --show-toplevel)
export WORK=${WORK:-$(mktemp -d)}
export PORT=${PORT:-3111}
export NODE_PATH=${NODE_PATH:-$(npm root -g)}
mkdir -p "$WORK/app" "$WORK/font" "$WORK/final"
git -C "$REPO" archive HEAD | tar -x -C "$WORK/app"
ln -sfn "$REPO/node_modules" "$WORK/app/node_modules"
python3 "$SRC/hook.py" "$WORK/app/src/App.tsx"
(cd "$WORK/font" && npm pack @fontsource/oswald@5 --silent >/dev/null && tar xzf ./*.tgz)
(cd "$WORK/app" && NODE_ENV=development exec "$REPO/node_modules/.bin/tsx" server.ts >"$WORK/server.log" 2>&1) &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT
for _ in $(seq 60); do curl -sf "http://localhost:$PORT" >/dev/null && break; sleep 1; done
for f in h v; do
  for group in poly city life; do FMT=$f node "$SRC/shoot.cjs" "$group"; done
  FMT=$f node "$SRC/work.cjs"
done
for f in h v; do FMT=$f node "$SRC/compose.cjs"; done
python3 "$SRC/audio.py"
for f in h v; do
  name=flatbody-trailer-16x9; [ "$f" = v ] && name=flatbody-trailer-shorts-9x16
  ffmpeg -v error -y -framerate 30 -i "$WORK/out_$f/%04d.jpg" -i "$WORK/mix.wav" -c:v libx264 -preset slow -crf 20 \
    -pix_fmt yuv420p -af loudnorm=I=-14:TP=-1.5 -ar 48000 -ac 2 -c:a aac -b:a 192k -movflags +faststart -shortest "$WORK/final/$name.mp4"
done
echo "Done: $WORK/final"
