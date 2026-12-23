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

RAW_BASE="https://raw.githubusercontent.com/$REPO/$BRANCH"
if [ -n "$MIRROR" ]; then
  RAW_BASE="${MIRROR%/}/$RAW_BASE"
fi

fetch_file() {
  rel="$1"
  dst="$TMP_DIR/$rel"
  mkdir -p "$(dirname "$dst")"
  curl -fsSL "$RAW_BASE/$rel" -o "$dst"
}

for f in package.json lib/manifest.cjs tools/asar-util.cjs tools/patch-asar.cjs; do
  fetch_file "$f"
done

for rel in $(node -e "console.log(require(process.argv[1]).ALL_DEPLOY_FILES.join('\n'))" "$TMP_DIR/lib/manifest.cjs"); do
  [ "$rel" = "manifest.cjs" ] && continue
  fetch_file "lib/$rel"
done

node "$TMP_DIR/tools/patch-asar.cjs" "$ACTION"
