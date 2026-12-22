#!/usr/bin/env sh
set -eu

REPO="${ANTUMI_SLIDER_REPO:-QH4Ze/antumi-effort-slider}"
BRANCH="${ANTUMI_SLIDER_BRANCH:-main}"
MIRROR="${ANTUMI_SLIDER_MIRROR:-}"
ACTION="install"
[ "${1:-}" = "--uninstall" ] && ACTION="uninstall"

if ! command -v node >/dev/null 2>&1; then
  echo "[Error] Node.js 20+ is required." >&2
  exit 1
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
mkdir -p "$TMP_DIR/lib" "$TMP_DIR/tools"

RAW_BASE="https://raw.githubusercontent.com/$REPO/$BRANCH"
if [ -n "$MIRROR" ]; then
  RAW_BASE="${MIRROR%/}/$RAW_BASE"
fi

for f in package.json lib/client.js lib/token-board.js lib/usage-collector.cjs tools/asar-util.cjs tools/patch-asar.cjs; do
  curl -fsSL "$RAW_BASE/$f" -o "$TMP_DIR/$f"
done

node "$TMP_DIR/tools/patch-asar.cjs" "$ACTION"
