#!/usr/bin/env bash
# Wasil AI dev-server watchdog (v4.1).
#
# Why: this sandbox has 4GB RAM. The Next.js dev server (Turbopack) keeps
# growing under sustained activity until a GLOBAL kernel OOM-kill terminates
# next-server and the app goes down (gateway shows "Internal Server Error").
#
# Measured (D18, 2026-11-05):
#   - kernel killed next-server in a global OOM at anon-rss 1,848,140KB
#     (dmesg: constraint=CONSTRAINT_NONE) — the kill line moves with the rest
#     of the sandbox's usage, so the guard must sit well below it;
#   - with turbopackMemoryLimit=768MB (next.config.ts) + Node old-space 1GB,
#     steady-state anon is ~1.4GB.
#
# What it does:
#   1. Health check every 15s — restarts `bun run dev` if port 3000 is dead.
#   2. Memory guard every 15s — if next-server ANON memory exceeds
#      RSS_LIMIT_KB (default 1.72GB — between the warm plateau and the
#      kernel's LOWEST observed kill line), restarts proactively so the
#      OOM-killer never strikes at a random moment. A controlled ~16s
#      pre-warmed restart beats a random death.
#   3. Preserves the previous dev.log as dev.log.prev on every restart
#      (crash evidence; tee truncates dev.log on boot).
#   4. Pre-warms hot routes after every restart so the first user request is
#      fast instead of hitting a 8-16s cold compile.

LOG=/home/z/my-project/dev-watchdog.log
# Single-instance lock (ISSUE-067): the platform boot, the package.json "dev"
# self-arm and manual runs can all reach this script — flock admits only the
# first holder, so exactly one supervisor of port 3000 ever exists. Lock lives
# in /tmp: self-cleaning on sandbox recycle.
exec 9> /tmp/wasil-dev-watchdog.lock
flock -n 9 || exit 0
# Liveness marker for the self-arm fast path in package.json "dev" (ISSUE-067):
# stale pid is safe (kill -0 fails → respawn attempt, then flock arbitrates).
echo $$ > /home/z/my-project/dev-watchdog.pid
PROJECT=/home/z/my-project
URL=http://localhost:3000/
RSS_LIMIT_KB=${RSS_LIMIT_KB:-1803366}   # anon: steady ~1.4GB, kernel kill seen at anon 1.848GB (D18)
# Anti-thrash: if two restarts happen within this window, pause before the next
# one so a pathological load can't turn the guard into a restart loop.
BACKOFF_SEC=${BACKOFF_SEC:-120}
last_restart=0

alive() {
  curl -s -o /dev/null --max-time 10 "$URL"
}

server_rss_kb() {
  local pid
  pid=$(pgrep -f "next-server" | head -1)
  [ -n "$pid" ] || return
  # Guard on ANONYMOUS memory (what the kernel OOM-killer actually acts on),
  # not total RSS — post-fix, Turbopack sheds caches to disk and those
  # file-backed pages inflate RSS while being harmlessly evictable.
  local anon
  anon=$(rg -o "^Anonymous:\s+\d+" /proc/"$pid"/smaps_rollup 2>/dev/null | rg -o "\d+")
  if [ -n "$anon" ]; then echo "$anon"; return; fi
  ps -o rss= -p "$pid" 2>/dev/null | tr -d ' '
}

prewarm() {
  # Compile the hot paths once so user requests are served warm.
  for p in / /chat/public-demo /api/widget/public-demo/config /api/auth/me /api/notifications; do
    curl -s -o /dev/null --max-time 40 "$URL$p"
  done
}

restart_server() {
  # Backoff: if the previous restart was less than 120s ago, wait first.
  local now; now=$(date +%s)
  if [ $((now - last_restart)) -lt "$BACKOFF_SEC" ]; then
    echo "[$(date '+%F %T')] backoff: restarting again too soon — waiting ${BACKOFF_SEC}s" >> "$LOG"
    sleep "$BACKOFF_SEC"
  fi
  last_restart=$(date +%s)
  echo "[$(date '+%F %T')] restarting dev server — reason: $1" >> "$LOG"
  # Preserve crash evidence before the new boot truncates dev.log.
  [ -f "$PROJECT/dev.log" ] && cp "$PROJECT/dev.log" "$PROJECT/dev.log.prev" 2>/dev/null
  pkill -f "next dev" 2>/dev/null
  pkill -f "next-server" 2>/dev/null
  pkill -f "bun run dev" 2>/dev/null
  sleep 2
  setsid -f bash -c "cd $PROJECT && exec bun run dev > /dev/null 2>&1 < /dev/null"
  local up=0
  for _ in $(seq 1 24); do
    sleep 5
    if alive; then up=1; break; fi
  done
  if [ "$up" = "1" ]; then
    echo "[$(date '+%F %T')] server up — pre-warming routes" >> "$LOG"
    prewarm
    echo "[$(date '+%F %T')] pre-warm done, server ready" >> "$LOG"
  else
    echo "[$(date '+%F %T')] ERROR: restart attempt did not come up" >> "$LOG"
  fi
}

echo "[$(date '+%F %T')] watchdog v4.1 started (pid $$, RSS limit ${RSS_LIMIT_KB}KB, backoff ${BACKOFF_SEC}s, restart-grace 45s)" >> "$LOG"

while true; do
  # --- Memory guard (checked before health so we act before OOM) ---
  # Post-restart grace: the pre-warm burst itself compiles 5 routes back to
  # back and can transiently graze the guard (observed twice on 2026-11-06:
  # guard re-tripped 15s after "pre-warm done", causing a 120s-backoff restart
  # loop under load). Skip the guard for 45s after our own restart — anon
  # settles at ~1.35GB well inside that window; real growth trips later checks.
  now=$(date +%s)
  rss=$(server_rss_kb)
  if [ -n "$rss" ] && [ "$rss" -gt "$RSS_LIMIT_KB" ] 2>/dev/null \
     && [ $((now - last_restart)) -ge 45 ]; then
    restart_server "next-server RSS ${rss}KB exceeds limit ${RSS_LIMIT_KB}KB"
    sleep 15
    continue
  fi

  # --- Health check ---
  if ! alive; then
    # Grace period: server might be mid-restart.
    sleep 5
    if ! alive; then
      restart_server "port 3000 not responding"
    fi
  fi

  sleep 15
done
