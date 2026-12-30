#!/usr/bin/env bash
# Auto-update the Flatbody dedicated server from the GitHub release "latest".
# Installed as /usr/local/sbin/flatbody-update and run by flatbody-update.timer.
set -euo pipefail

RELEASE_URL="${FLATBODY_RELEASE_URL:-https://github.com/Mirazstudio-offical/flatbody/releases/download/latest/flatbody-server.zip}"
APP_DIR="${FLATBODY_APP_DIR:-/opt/flatbody-server}"
PREV_DIR="${FLATBODY_PREV_DIR:-${APP_DIR}.prev}"
FAILED_DIR="${FLATBODY_FAILED_DIR:-${APP_DIR}.failed}"
STATE_DIR="${FLATBODY_STATE_DIR:-/var/lib/flatbody-updater}"
STATE_FILE="$STATE_DIR/deployed.fingerprint"
FAILED_FILE="$STATE_DIR/failed.fingerprint"
SERVICE="${FLATBODY_SERVICE:-flatbody-server}"
HEALTH_URL="${FLATBODY_HEALTH_URL:-http://127.0.0.1:3001/health}"
SMOKE_TIMEOUT="${FLATBODY_SMOKE_TIMEOUT:-25}"
HEALTH_TIMEOUT="${FLATBODY_HEALTH_TIMEOUT:-30}"
DRY_RUN="${FLATBODY_UPDATE_DRY_RUN:-0}"

if [ "${1:-}" = "--dry-run" ]; then
  DRY_RUN=1
fi

log() {
  printf '%s [flatbody-update] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

die() {
  log "ERROR: $*"
  exit 1
}

install -d -o root -g root -m 700 "$STATE_DIR"
exec 9>"$STATE_DIR/lock"
flock -n 9 || {
  log "another update is already running, skipping"
  exit 0
}

work=""
smoke_pid=""
cleanup() {
  if [ -n "$smoke_pid" ] && kill -0 "$smoke_pid" 2>/dev/null; then
    kill "$smoke_pid" 2>/dev/null || true
    wait "$smoke_pid" 2>/dev/null || true
  fi
  if [ -n "$work" ] && [ -d "$work" ]; then
    rm -rf "$work"
  fi
}
trap cleanup EXIT

app_parent="$(dirname "$APP_DIR")"
[ -d "$app_parent" ] || die "parent directory does not exist: $app_parent"
work="$(mktemp -d "$app_parent/.flatbody-update.XXXXXX")"
chmod 755 "$work"
zip_file="$work/flatbody-server.zip"
stage="$work/release"
mkdir -p "$stage"

log "checking $RELEASE_URL"
curl -fsSL --retry 3 --retry-delay 5 --connect-timeout 15 --max-time 120 "$RELEASE_URL" -o "$zip_file" \
  || die "download failed"

python3 - "$zip_file" "$stage" <<'PY' || die "invalid release archive"
import sys
import zipfile

zip_path, dest = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(zip_path) as z:
    for info in z.infolist():
        name = info.filename
        parts = name.replace("\\", "/").split("/")
        if name.startswith("/") or ".." in parts:
            raise SystemExit(f"unsafe path in archive: {name}")
        mode = (info.external_attr >> 16) & 0o170000
        if mode == 0o120000:
            raise SystemExit(f"symlink in archive: {name}")
    bad = z.testzip()
    if bad:
        raise SystemExit(f"corrupt archive member: {bad}")
    z.extractall(dest)
PY

[ -f "$stage/server.mjs" ] || die "release has no server.mjs"

chown -R root:root "$stage"
find "$stage" -type d -exec chmod 755 {} +
find "$stage" -type f -exec chmod 644 {} +
for script in "$stage"/auto-update/*.sh; do
  [ -f "$script" ] && chmod 755 "$script"
done

fingerprint="$(cd "$stage" && find . -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | awk '{print $1}')"
log "release fingerprint: $fingerprint"

if [ -f "$STATE_FILE" ] && [ "$(cat "$STATE_FILE")" = "$fingerprint" ] && [ -f "$APP_DIR/server.mjs" ]; then
  log "already up to date"
  exit 0
fi

if [ -f "$FAILED_FILE" ] && [ "$(cat "$FAILED_FILE")" = "$fingerprint" ]; then
  log "this release previously failed deployment, waiting for a new release"
  exit 0
fi

log "validating new release"
node --check "$stage/server.mjs" || die "node --check failed"

smoke_port="$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1]); s.close()')"
smoke_data="$work/smoke-data"
mkdir -p "$smoke_data"
log "smoke testing on 127.0.0.1:$smoke_port"
(
  cd "$stage"
  exec 9>&-
  export HOST=127.0.0.1
  export PORT="$smoke_port"
  export ROOM_CODE=updatecheck
  export SERVER_NAME="Update Check"
  export GAME_MODE=freeroam
  export MAX_PLAYERS=2
  export TRAFFIC_ENABLED=false
  export VEHICLE_COUNT=5
  export PEDESTRIAN_COUNT=0
  export PASSWORD_REQUIRED=false
  export TICK_HZ=20
  export SYNC_HZ=8
  export DATA_DIR="$smoke_data"
  export NODE_ENV=production
  exec node "$stage/server.mjs"
) >"$work/smoke.log" 2>&1 &
smoke_pid=$!

smoke_ok=0
for _ in $(seq 1 "$SMOKE_TIMEOUT"); do
  if ! kill -0 "$smoke_pid" 2>/dev/null; then
    break
  fi
  if curl -fsS --max-time 2 "http://127.0.0.1:$smoke_port/health" >/dev/null 2>&1; then
    smoke_ok=1
    break
  fi
  sleep 1
done

if [ "$smoke_ok" -ne 1 ]; then
  log "smoke test failed; last log lines:"
  tail -n 20 "$work/smoke.log" || true
  die "new release failed smoke test"
fi

kill "$smoke_pid" 2>/dev/null || true
wait "$smoke_pid" 2>/dev/null || true
smoke_pid=""
log "smoke test passed"

if [ "$DRY_RUN" = "1" ]; then
  log "dry run: skipping deployment"
  exit 0
fi

[ -f "$APP_DIR/server.mjs" ] || die "installed server not found at $APP_DIR/server.mjs"

start_and_wait() {
  systemctl start "$SERVICE"
  for _ in $(seq 1 "$HEALTH_TIMEOUT"); do
    if systemctl is-active --quiet "$SERVICE" && curl -fsS --max-time 2 "$HEALTH_URL" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  return 1
}

log "deploying new release"
rm -rf "$FAILED_DIR"
systemctl stop "$SERVICE"
if [ -d "$PREV_DIR" ]; then
  rm -rf "$PREV_DIR"
fi
mv "$APP_DIR" "$PREV_DIR"
mv "$stage" "$APP_DIR"
chown -R root:root "$APP_DIR"

if start_and_wait; then
  printf '%s\n' "$fingerprint" > "$STATE_FILE"
  rm -f "$FAILED_FILE"
  log "updated successfully; $SERVICE is active"
  exit 0
fi

log "new release did not become healthy; rolling back"
systemctl stop "$SERVICE" || true
mv "$APP_DIR" "$FAILED_DIR"
mv "$PREV_DIR" "$APP_DIR"
if start_and_wait; then
  printf '%s\n' "$fingerprint" > "$FAILED_FILE"
  log "ROLLBACK OK: previous release restored and healthy"
else
  log "ROLLBACK FAILED: service is not healthy"
fi
exit 1
