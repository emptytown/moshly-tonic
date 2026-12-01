#!/usr/bin/env bash
# MCore's source of truth is emptytown/moshly-modules (modules/MCore). Copy it into this app:
#   scripts/sync-mcore.sh [path/to/moshly-modules]     (default: ../moshly-modules)
set -euo pipefail
SRC="${1:-../moshly-modules}/modules/MCore"
[ -d "$SRC/core" ] || { echo "MCore not found at $SRC" >&2; exit 1; }
rm -rf src/mcore && mkdir -p src/mcore && cp -R "$SRC"/. src/mcore/
echo "src/mcore updated from $SRC — run: npx vitest run tests/unit/mcore-boundary.test.ts"
