#!/usr/bin/env bash
# Wasil AI backup (ISSUE-016): consistent SQLite snapshot + secret bundle + sha256 manifest.
#
# Strategy: scheduled verified file-copy via `VACUUM INTO` (bun:sqlite — the
# sandbox has no sqlite3 CLI and no daemons are allowed). VACUUM INTO is safe
# against a live WAL database and yields a compacted, self-contained file.
# Runbook: docs/runbooks/backup-restore-runbook.md
#
# Usage: scripts/backup.sh [out-root]   (default ./backups; BACKUP_KEEP=7)
# The bundle contains .env/.auth-secret — secrets. Keep the target encrypted
# or off shared storage; never commit it (backups/ is gitignored).
set -euo pipefail

PROJECT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_ROOT="${1:-$PROJECT/backups}"
KEEP="${BACKUP_KEEP:-7}"

# Resolve the live DB path: explicit env wins over .env (same precedence as the app).
DB_URL="${DATABASE_URL:-}"
if [ -z "$DB_URL" ] && [ -f "$PROJECT/.env" ]; then
  DB_URL="$(grep -E '^DATABASE_URL=' "$PROJECT/.env" | head -1 | cut -d= -f2-)"
fi
[ -n "$DB_URL" ] || { echo "backup: no DATABASE_URL found (env or .env)" >&2; exit 1; }
DB_FILE="${DB_URL#file:}"
[ -f "$DB_FILE" ] || { echo "backup: DB file not found: $DB_FILE" >&2; exit 1; }

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DEST="$OUT_ROOT/$STAMP"
mkdir -p "$DEST"
chmod 700 "$DEST" "$OUT_ROOT" 2>/dev/null || true
T0=$(date +%s%3N)

# 1. Consistent snapshot. Readonly source; target must not pre-exist.
SNAP="$DEST/db.sqlite"
rm -f "$SNAP"
SNAP="$SNAP" DB_FILE="$DB_FILE" bun -e '
  import { Database } from "bun:sqlite";
  const src = process.env.DB_FILE!;
  const target = process.env.SNAP!;
  if (target.includes("\x27")) throw new Error("target path must not contain single quotes");
  const db = new Database(src, { readonly: true });
  db.exec("VACUUM INTO \x27" + target + "\x27");
  db.close();
'

# 2. Secret bundle — the DB is WORTHLESS without its keys (D19: restoring
#    without the secret silently breaks field decryption).
COPIED="db.sqlite"
if [ -f "$PROJECT/.env" ]; then cp "$PROJECT/.env" "$DEST/.env"; chmod 600 "$DEST/.env"; COPIED="$COPIED .env"; fi
if [ -f "$PROJECT/.auth-secret" ]; then
  cp "$PROJECT/.auth-secret" "$DEST/.auth-secret"; chmod 600 "$DEST/.auth-secret"; COPIED="$COPIED .auth-secret"
fi

# 3. Integrity manifest (sha256 of every bundled file).
( cd "$DEST" && sha256sum $COPIED > MANIFEST.sha256 )

# 4. Retention: keep the newest BACKUP_KEEP bundles.
RETAINED=$(find "$OUT_ROOT" -maxdepth 1 -type d -name '20*' | sort -r | tail -n +$((KEEP + 1)) || true)
if [ -n "$RETAINED" ]; then echo "$RETAINED" | xargs rm -rf; fi

T1=$(date +%s%3N)
echo "backup ok: $DEST (took $((T1 - T0)) ms)"
ls -la "$DEST"
