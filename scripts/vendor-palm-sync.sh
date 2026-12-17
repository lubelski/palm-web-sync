#!/usr/bin/env bash
# Rebuild vendor/palm-sync from a pinned commit of github.com/jichu4n/palm-sync.
#
# palm-sync is not published to the npm registry, and installing it as a git
# dependency would pull in its native Node modules (usb, serialport) and run its
# full prepack (lint, build, tests). So we build its browser bundle once, at a
# pinned commit, and commit the result. See vendor/palm-sync/README.md.
#
# Usage: scripts/vendor-palm-sync.sh [commit]
set -euo pipefail

COMMIT="${1:-f4da46b8fc400c611fddba2cb4be5c236d03e2f2}"
REPO_URL="https://github.com/jichu4n/palm-sync.git"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/vendor/palm-sync"
WORK="$(mktemp -d)"
mkdir -p "$OUT"
trap 'rm -rf "$WORK"' EXIT

echo "Cloning palm-sync at $COMMIT"
git clone --quiet "$REPO_URL" "$WORK/palm-sync"
git -C "$WORK/palm-sync" checkout --quiet "$COMMIT"

echo "Installing its dependencies (scripts disabled, so no native builds)"
(cd "$WORK/palm-sync" && npm ci --ignore-scripts --no-audit --no-fund --loglevel=error)

echo "Bundling"
node "$ROOT/scripts/vendor-palm-sync-bundle.cjs" "$WORK/palm-sync" "$OUT"

VERSION="$(node -p "require('$WORK/palm-sync/package.json').version")"
cat > "$OUT/SOURCE.txt" <<EOF
palm-sync $VERSION
Source: $REPO_URL
Commit: $COMMIT
Built by scripts/vendor-palm-sync.sh with browserify (the same settings as
palm-sync's own build-browser-bundle, without inline source maps or full paths).
No changes were made to palm-sync's source.
EOF
echo "Done: $OUT"
