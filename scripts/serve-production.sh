#!/usr/bin/env bash
# Serve :3000 from the production standalone artifact when present
# (watchdog v5.0 / ISSUE-071); fall back to legacy `next dev` when no
# artifact exists (fresh sandbox before the first successful build).
#
# This is the single boot entrypoint for :3000 — referenced by
# package.json "dev" (which the platform's .zscripts/dev.sh invokes at
# sandbox boot) and by the watchdog's restart path. Keeping one entrypoint
# means local preview serving and deployed serving are the same artifact
# class (production standalone), which is what fixed the publish OOM chain.
set -u

PROJECT=/home/z/my-project
STANDALONE="$PROJECT/.next/standalone/server.js"

if [ -f "$STANDALONE" ]; then
  cd "$PROJECT/.next/standalone" || exit 1
  export NODE_ENV=production
  export PORT="${PORT:-3000}"
  # FORCE 0.0.0.0: container runtimes (this sandbox and FC) always set
  # HOSTNAME to the container hostname, and Next's standalone server uses
  # it as the BIND address — binding the container IP makes the gateway's
  # localhost:3000 upstream refuse connections (observed live 2026-11-12:
  # server bound 21.0.9.120:3000, localhost curl 000). Same failure would
  # hit the deployed FC runtime via start.sh's ${HOSTNAME:-0.0.0.0}.
  export HOSTNAME=0.0.0.0
  # Absolute path: the standalone server's cwd is .next/standalone, so any
  # relative DB path would silently resolve to the wrong location.
  export DATABASE_URL="${DATABASE_URL:-file:$PROJECT/db/custom.db}"
  exec bun server.js
else
  cd "$PROJECT" || exit 1
  exec "$PROJECT/node_modules/.bin/next" dev -p 3000
fi
