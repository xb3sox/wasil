#!/usr/bin/env bash
# Wasil AI restore (ISSUE-016): verify the bundle manifest, restore the DB to
# an EXPLICIT target (never the live DB) and secrets to a scratch dir.
# Runbook: docs/RUNBOOKS.md#backup_restore_runbook
#
# Usage: scripts/restore.sh <bundle-dir> --target-db <path> --secrets-dir <path>
set -euo pipefail

usage() { echo "usage: restore.sh <bundle-dir> --target-db <path> --secrets-dir <path>" >&2; exit 2; }
[ $# -ge 1 ] || usage
BUNDLE="$1"; shift
TARGET_DB=""; SECRETS_DIR=""
while [ $# -gt 0 ]; do
  case "$1" in
    --target-db) TARGET_DB="${2:-}"; shift 2 ;;
    --secrets-dir) SECRETS_DIR="${2:-}"; shift 2 ;;
    *) usage ;;
  esac
done
[ -d "$BUNDLE" ] && [ -n "$TARGET_DB" ] && [ -n "$SECRETS_DIR" ] || usage

# Guard 1: never restore OVER the running app's database — drills restore to
# scratch copies (e.g. db/drill.db) booted with an overridden DATABASE_URL.
PROJECT="$(cd "$(dirname "$0")/.." && pwd)"
LIVE_DB=""
if [ -f "$PROJECT/.env" ]; then
  LIVE_DB="$(grep -E '^DATABASE_URL=' "$PROJECT/.env" | head -1 | cut -d= -f2- | sed 's#^file:##')"
fi
T="$(readlink -f "$TARGET_DB")"
if [ -n "$LIVE_DB" ] && [ "$T" = "$(readlink -f "$LIVE_DB")" ]; then
  echo "restore: refusing — target equals the LIVE database ($T). Use a scratch copy." >&2
  exit 1
fi
case "$T" in
  */db/custom.db) echo "restore: refusing — db/custom.db is the live runtime DB path." >&2; exit 1 ;;
esac

T0=$(date +%s%3N)

# 1. Integrity: every bundled file must match its manifest sha256.
( cd "$BUNDLE" && sha256sum -c MANIFEST.sha256 )

# 2. Database.
mkdir -p "$(dirname "$TARGET_DB")"
cp "$BUNDLE/db.sqlite" "$TARGET_DB"

# 3. Secrets — refuse to overwrite anything already on disk.
mkdir -p "$SECRETS_DIR"; chmod 700 "$SECRETS_DIR"
for f in .env .auth-secret; do
  if [ -f "$BUNDLE/$f" ]; then
    [ -e "$SECRETS_DIR/$f" ] && { echo "restore: $SECRETS_DIR/$f already exists — remove it first" >&2; exit 1; }
    cp "$BUNDLE/$f" "$SECRETS_DIR/$f"; chmod 600 "$SECRETS_DIR/$f"
  fi
done

T1=$(date +%s%3N)
echo "restore ok: db → $TARGET_DB, secrets → $SECRETS_DIR (took $((T1 - T0)) ms)"
echo "next: boot with DATABASE_URL=file:$(readlink -f "$TARGET_DB") and AUTH_SECRET from $SECRETS_DIR, then GET /api/health"
