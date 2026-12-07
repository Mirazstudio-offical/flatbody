#!/usr/bin/env bash
# Prints TypeScript errors that exist in the working tree but not on origin/main.
# Usage: scripts/tsc-new-errors.sh [base-ref]   (default: origin/main)
# Exit code 1 when there are new errors. Line numbers are ignored when comparing,
# so moving existing code around does not count as a new error.
set -euo pipefail

BASE_REF="${1:-origin/main}"
ROOT="$(git rev-parse --show-toplevel)"
TMP="$(mktemp -d)"
trap 'git -C "$ROOT" worktree remove --force "$TMP/base" >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT

normalize() { grep "error TS" | sed -E 's/^([^(]+)\([0-9,]+\)/\1/' | sort; }

git -C "$ROOT" fetch -q origin main || true
git -C "$ROOT" worktree add -q --detach "$TMP/base" "$BASE_REF"
ln -s "$ROOT/node_modules" "$TMP/base/node_modules"

(cd "$TMP/base" && npx tsc --noEmit 2>&1 | normalize > "$TMP/base.txt") || true
(cd "$ROOT" && npx tsc --noEmit 2>&1 | tee "$TMP/now_full.txt" | normalize > "$TMP/now.txt") || true

echo "errors on $BASE_REF: $(wc -l < "$TMP/base.txt")   errors now: $(wc -l < "$TMP/now.txt")"
NEW="$(comm -13 "$TMP/base.txt" "$TMP/now.txt")"
if [ -n "$NEW" ]; then
  echo "NEW errors compared with $BASE_REF:"
  echo "$NEW"
  exit 1
fi
echo "No new TypeScript errors compared with $BASE_REF."
