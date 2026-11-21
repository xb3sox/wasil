#!/usr/bin/env bash
# Wasil AI server watchdog (v5.0) — production serving + publish coordination.
#
# v5 (ISSUE-071) architecture change: port 3000 now serves the PRODUCTION
# standalone build (the same artifact class the platform's publish flow
# deploys for the public URL), not the Turbopack dev server.
#
# Evidence (2026-11-12):
#   - dev baseline anon reached ~1.8GB AT BOOT — above the 1.803GB guard —
#     so v4.2 restarted dev every few minutes (5+ restarts in one evening);
#     every restart blanks the gateway → the preview flaps dark.
#   - The platform publish flow (.zscripts/build.sh, runs beside this
#     server) OOM-died AGAIN at 20:42-20:43 (dmesg pid 2162 anon 1.77GB;
#     empty /tmp/build_fullstack_1794516131): the RSS guard restarted dev
#     while the build was spinning up and dev's prewarm burst + build
#     exceeded the 4GB sandbox. The v4.2 stand-down lost that race because
#     "next build" process detection lags the build's mkdir by seconds.
#   - The production standalone server idles at ~200-300MB: publish builds
#     always get memory headroom, the preview stops flapping, and local
#     serving matches the deployed serving.
#
# What v5 does:
#   1. Health check every 15s on :3000. serve-production.sh decides prod vs
#      legacy dev by artifact presence; v5 supervises whichever is running.
#   2. Memory guard: prod limit 1GB (steady ~300MB, catches leaks); legacy
#      dev keeps the D18 guard (1.803GB).
#   3. Publish coordination (race-hardened):
#      - detect builds EARLY: build processes OR a fresh build_fullstack dir
#        without its tarball (build.sh mkdirs the dir seconds before
#        spawning next build — the exact race that killed 20:42);
#      - stop `next dev` memory donors immediately on detection; production
#        :3000 STAYS UP (preview no longer goes dark during publish);
#      - checkpoint the SQLite WAL repeatedly during the build so the
#        platform's packaging cp always sees a near-empty WAL;
#      - after the build: if a fresh artifact exists, swap :3000 to it
#        (preview serves the just-published version); if the build failed,
#        keep serving the old artifact. A server death DURING a running
#        build defers its restart to build end (never exec from files that
#        next build is rewriting).
#   4. Kept from v4.2: flock single-instance, restart backoff, prewarm of
#      hot routes, 45s post-restart grace for the memory guard.

LOG=/home/z/my-project/dev-watchdog.log
PROJECT=/home/z/my-project
# No trailing slash: prewarm joins "$URL$p" with p="/" — "http://localhost:3000/"
# + "/" produced "//", and a raw GET // request line makes Next's SSR runtime
# throw "TypeError: Invalid URL (input '//', base 'http://n')" into dev.log on
# every restart+prewarm cycle (reproduced 2026-11-18; the request itself is
# still answered with a correct 308 → /, only the log noise was wrong).
URL=http://localhost:3000
STANDALONE=$PROJECT/.next/standalone/server.js
# Prod idles ~300MB; 1GB catches leaks with a wide margin. Legacy dev limit
# recalibrated 2026-11-21 (flat-surface session): the D18 1.803GB number was
# a restart LOOP against a 4GB cgroup (verified /sys/fs/cgroup/memory.max =
# 4GiB) — dev's Turbopack cache legitimately grows past it while route after
# route compiles, and every guard trip blanks the preview for ~60s. 2.75GB
# anon keeps ~1.2GB headroom for chrome/python/agent tooling and still
# catches a runaway before the cgroup OOM would.
PROD_RSS_LIMIT_KB=${PROD_RSS_LIMIT_KB:-1048576}
DEV_RSS_LIMIT_KB=${DEV_RSS_LIMIT_KB:-2883584}
BACKOFF_SEC=${BACKOFF_SEC:-120}
# An abandoned build dir (build died before tarring) stops counting as
# "pending" after this window so it can never wedge coordination.
BUILD_DIR_MAX_AGE_SEC=${BUILD_DIR_MAX_AGE_SEC:-1800}
LOG_MAX_BYTES=$((20 * 1024 * 1024))
last_restart=0
build_mode=0
build_started=0
prod_died_in_build=0

exec 9> /tmp/wasil-dev-watchdog.lock
flock -n 9 || exit 0
echo $$ > /home/z/my-project/dev-watchdog.pid

log() { echo "[$(date '+%F %T')] $*" >> "$LOG"; }

rotate_logs() {
  local size
  size=$(stat -c%s "$PROJECT/dev.log" 2>/dev/null || echo 0)
  if [ "$size" -gt "$LOG_MAX_BYTES" ]; then
    mv "$PROJECT/dev.log" "$PROJECT/dev.log.1" 2>/dev/null || true
  fi
}

alive() {
  curl -s -o /dev/null --max-time 10 "$URL"
}

prod_running() {
  pgrep -f "bun server\.js" > /dev/null 2>&1
}

rss_kb() {
  local pid anon
  pid=$(pgrep -f "bun server\.js" | head -1)
  if [ -z "$pid" ]; then pid=$(pgrep -f "next-server" | head -1); fi
  [ -n "$pid" ] || return
  # Guard on ANONYMOUS memory (what the kernel OOM-killer acts on), not RSS —
  # Turbopack sheds caches to disk and file-backed pages inflate RSS harmlessly.
  anon=$(rg -o "^Anonymous:\s+\d+" /proc/"$pid"/smaps_rollup 2>/dev/null | rg -o "\d+")
  if [ -n "$anon" ]; then echo "$anon"; return; fi
  ps -o rss= -p "$pid" 2>/dev/null | tr -d ' '
}

rss_limit_kb() {
  if prod_running; then echo "$PROD_RSS_LIMIT_KB"; else echo "$DEV_RSS_LIMIT_KB"; fi
}

prewarm() {
  for p in / /chat/public-demo /api/widget/public-demo/config /api/auth/me /api/notifications /api/health; do
    curl -s -o /dev/null --max-time 40 "$URL$p"
  done
}

stop_dev_donors() {
  # Kill dev-mode processes ONLY (`next dev`/`next-server`); a production
  # `bun server.js` on :3000 is deliberately left alone — it is ~300MB and
  # keeps the preview alive through the whole publish.
  if pgrep -f "next dev" > /dev/null 2>&1 || pgrep -f "next-server" > /dev/null 2>&1; then
    pkill -f "next dev" 2>/dev/null
    pkill -f "next-server" 2>/dev/null
    log "stopped dev memory donor(s) for the build"
  fi
}

checkpoint_db() {
  # No-op on a quiet DB; keeps the WAL near-empty for the packaging cp.
  bun "$PROJECT/scripts/db-checkpoint.ts" >> "$LOG" 2>&1 || true
}

build_processes_running() {
  pgrep -f "next build" > /dev/null 2>&1 \
    || pgrep -f "bun run build" > /dev/null 2>&1 \
    || pgrep -f ".zscripts/build.sh" > /dev/null 2>&1
}

fresh_build_dir_pending() {
  # A build_fullstack dir WITHOUT its tarball, created recently = the build
  # has been requested and its processes are about to spawn (or died).
  local dir now mtime age tarball
  now=$(date +%s)
  for dir in /tmp/build_fullstack_*/; do
    [ -d "$dir" ] || continue
    tarball="${dir%/}.tar.gz"
    if [ ! -f "$tarball" ]; then
      mtime=$(stat -c%Y "$dir" 2>/dev/null || echo "$now")
      age=$((now - mtime))
      if [ "$age" -lt "$BUILD_DIR_MAX_AGE_SEC" ]; then return 0; fi
    fi
  done
  return 1
}

build_in_progress() {
  build_processes_running || fresh_build_dir_pending
}

artifact_updated_since() {
  [ -f "$STANDALONE" ] || return 1
  local m
  m=$(stat -c%Y "$STANDALONE" 2>/dev/null || echo 0)
  [ "$m" -gt "$1" ]
}

restart_server() {
  local now; now=$(date +%s)
  if [ $((now - last_restart)) -lt "$BACKOFF_SEC" ]; then
    log "backoff: restarting again too soon — waiting ${BACKOFF_SEC}s"
    sleep "$BACKOFF_SEC"
  fi
  last_restart=$(date +%s)
  log "restarting :3000 — reason: $1"
  pkill -f "next dev" 2>/dev/null
  pkill -f "next-server" 2>/dev/null
  pkill -f "bun server\.js" 2>/dev/null
  sleep 2
  # 9>&-: the setsid child must NOT inherit the flock fd (ISSUE-068).
  # Append mode (>>) — never truncate crash evidence.
  setsid -f bash -c "cd $PROJECT && exec 9>&- && exec bash scripts/serve-production.sh >> dev.log 2>&1 < /dev/null"
  local up=0
  for _ in $(seq 1 24); do
    sleep 5
    if alive; then up=1; break; fi
  done
  if [ "$up" = "1" ]; then
    log "server up — pre-warming routes"
    prewarm
    log "pre-warm done, server ready"
  else
    log "ERROR: restart attempt did not come up"
  fi
}

finish_build() {
  local now; now=$(date +%s)
  if artifact_updated_since "$build_started" || [ "$prod_died_in_build" = "1" ]; then
    if [ -f "$STANDALONE" ]; then
      log "build finished — swapping :3000 to the fresh artifact"
      restart_server "post-build artifact swap"
    else
      log "build finished but the standalone artifact is MISSING — not swapping"
      if [ "$prod_died_in_build" = "1" ]; then
        log ":3000 died during build and no artifact exists — attempting restart (legacy dev fallback)"
        restart_server "post-build recovery without artifact"
      fi
    fi
  else
    log "build ended without a fresh artifact (failed or aborted) — keeping the current server"
    if ! alive && ! prod_running; then
      restart_server "server down after failed build"
    fi
  fi
  prod_died_in_build=0
}

log "watchdog v5.0 started (pid $$, prod RSS limit ${PROD_RSS_LIMIT_KB}KB, dev limit ${DEV_RSS_LIMIT_KB}KB, backoff ${BACKOFF_SEC}s)"
if [ -f "$STANDALONE" ]; then
  log "mode: production standalone serving on :3000"
else
  log "mode: legacy dev fallback (no standalone artifact yet)"
fi

while true; do
  rotate_logs

  # --- Publish coordination (checked FIRST; also starves the RSS guard) ---
  if build_in_progress; then
    if [ "$build_mode" = "0" ]; then
      build_mode=1
      build_started=$(date +%s)
      log "publish build detected — coordinating (dev donors stopped, WAL checkpoints on, :3000 kept up)"
      stop_dev_donors
      checkpoint_db
    fi
    if build_processes_running; then
      checkpoint_db
      if ! alive; then
        sleep 10
        if ! alive && ! prod_running; then
          prod_died_in_build=1
          log ":3000 died during the build — restart deferred to build end"
        fi
      fi
    fi
    sleep 15
    continue
  elif [ "$build_mode" = "1" ]; then
    build_mode=0
    finish_build
  fi

  # --- Memory guard ---
  # 45s post-restart grace: boot/prewarm bursts can transiently graze the
  # guard (observed 2026-11-06); real growth trips later checks.
  now=$(date +%s)
  rss=$(rss_kb)
  limit=$(rss_limit_kb)
  if [ -n "$rss" ] && [ "$rss" -gt "$limit" ] 2>/dev/null \
     && [ $((now - last_restart)) -ge 45 ]; then
    restart_server "server RSS ${rss}KB exceeds limit ${limit}KB"
    sleep 15
    continue
  fi

  # --- Health check ---
  if ! alive; then
    sleep 5
    if ! alive; then
      restart_server "port 3000 not responding"
    fi
  fi

  sleep 15
done
