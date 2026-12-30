#!/usr/bin/env bash
# Install auto-update for an already deployed Flatbody dedicated server.
# Usage: sudo ./auto-update/install.sh [app-dir] [service-name]
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root (sudo)." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${1:-${FLATBODY_APP_DIR:-/opt/flatbody-server}}"
SERVICE="${2:-${FLATBODY_SERVICE:-flatbody-server}}"
HEALTH_URL="${FLATBODY_HEALTH_URL:-http://127.0.0.1:3001/health}"

if [ ! -f "$APP_DIR/server.mjs" ]; then
  echo "server.mjs not found in $APP_DIR. Unpack the release there first." >&2
  exit 1
fi
if ! systemctl cat "${SERVICE}.service" >/dev/null 2>&1; then
  echo "Service ${SERVICE}.service not found. Install and enable it first." >&2
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  echo "node not found in PATH." >&2
  exit 1
fi
for bin in curl python3 flock sha256sum; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "Required command not found: $bin" >&2
    exit 1
  fi
done

install -o root -g root -m 755 "$SCRIPT_DIR/flatbody-update.sh" /usr/local/sbin/flatbody-update
install -o root -g root -m 644 "$SCRIPT_DIR/flatbody-update.service" /etc/systemd/system/flatbody-update.service
install -o root -g root -m 644 "$SCRIPT_DIR/flatbody-update.timer" /etc/systemd/system/flatbody-update.timer
install -d -o root -g root -m 755 /etc/default
cat > /etc/default/flatbody-update <<EOF
FLATBODY_APP_DIR=$APP_DIR
FLATBODY_SERVICE=$SERVICE
FLATBODY_HEALTH_URL=$HEALTH_URL
EOF
chmod 644 /etc/default/flatbody-update

systemctl daemon-reload
systemctl enable --now flatbody-update.timer

echo "Auto-update installed."
echo "  app dir:  $APP_DIR"
echo "  service:  $SERVICE"
echo "  config:   /etc/default/flatbody-update"
echo "  timer:    systemctl list-timers flatbody-update.timer"
echo "  logs:     journalctl -u flatbody-update.service -n 50 --no-pager"
echo "  dry run:  /usr/local/sbin/flatbody-update --dry-run"
