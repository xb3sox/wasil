#!/usr/bin/env bash
# Wasil AI dev-server watchdog (v2).
#
# Why: this sandbox has 4GB RAM. The Next.js dev server (Turbopack) plateaus
# around 1.6-1.8GB RSS and, under sustained activity, keeps growing until the
# kernel OOM-killer terminates next-server at ~1.99GB (observed twice) and the
# app goes down (gateway shows "Internal Server Error").
#
# What it does:
#   1. Health check every 30s — restarts `bun run dev` if port 3000 is dead.
#   2. Memory guard — if next-server RSS exceeds RSS_LIMIT_KB (default 1.85GB,
#      i.e. BETWEEN the warm plateau and the kernel's observed kill line),
#      restarts proactively so the OOM-killer never strikes at a random moment.
#      A controlled ~15s pre-warmed restart beats a random death.
#   3. Preserves the previous dev.log as dev.log.prev on every restart
#      (crash evidence; tee truncates dev.log on boot).
#   4. Pre-warms hot routes after every restart so the first user request is
#      fast instead of hitting a 8-16s cold compile.

LOG=/home/z/my-project/dev-watchdog.log
PROJECT=/home/z/my-project
URL=http://localhost:3000/
RSS_LIMIT_KB=${RSS_LIMIT_KB:-1850000}

alive() {
  curl -s -o /dev/null --max-time 10 "$URL"
}

server_rss_kb() {
  local pid
  pid=$(pgrep -f "next-server" | head -1)
  [ -n "$pid" ] && ps -o rss= -p "$pid" 2>/dev/null | tr -d ' '
}

prewarm() {
  # Compile the hot paths once so user requests are served warm.
  for p in / /chat/public-demo /api/widget/public-demo/config /api/auth/me /api/notifications; do
    curl -s -o /dev/null --max-time 40 "$URL$p"
  done
}

restart_server() {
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

echo "[$(date '+%F %T')] watchdog v2 started (pid $$, RSS limit ${RSS_LIMIT_KB}KB)" >> "$LOG"

while true; do
  # --- Memory guard (checked before health so we act before OOM) ---
  rss=$(server_rss_kb)
  if [ -n "$rss" ] && [ "$rss" -gt "$RSS_LIMIT_KB" ] 2>/dev/null; then
    restart_server "next-server RSS ${rss}KB exceeds limit ${RSS_LIMIT_KB}KB"
    sleep 30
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

  sleep 30
done
