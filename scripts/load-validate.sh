#!/usr/bin/env bash
# OOM-fix load validation v2 (DECISIONS D18 follow-up)
# Phase A: warm dashboard APIs (authed) + real pages
# Phase B: real AI chat turns through the widget endpoint (z-ai SDK path)
# Phase C: ANON-memory sampling every 60s for 8 min (kernel-kill metric),
#          re-resolving the PID each sample so watchdog restarts are detected.
# Pass: anon steady <=1.6GB, no unexplained deaths, all core routes 2xx.
set -u
BASE="http://localhost:3000"
JAR=/tmp/wasil-cookies.txt
OUT=/tmp/load-final.log
: > "$OUT"
log() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$OUT"; }
anon_kb() {
  local pid; pid=$(pgrep -f "next-server" | head -1)
  [ -n "$pid" ] || { echo "0 0"; return; }
  local a; a=$(rg -o "^Anonymous:\s+\d+" /proc/"$pid"/smaps_rollup 2>/dev/null | rg -o "\d+")
  echo "${a:-0} $pid"
}

log "=== Phase A: login + route warm ==="
LOGIN=$(curl -s -c "$JAR" -X POST "$BASE/api/auth/demo-login" -H 'Content-Type: application/json' -d '{}' -o /tmp/login.json -w "%{http_code}")
log "demo-login: $LOGIN"
FAIL_A=0
for r in "/api/auth/me" "/api/org/memberships" "/api/notifications" "/api/conversations" \
         "/api/usage/summary" "/api/onboarding" "/api/analytics/overview?range=7d" \
         "/api/config" "/api/health" "/" "/chat/public-demo" "/help"; do
  c=$(curl -s -b "$JAR" -o /dev/null -w "%{http_code}" --max-time 60 "$BASE$r")
  log "  $r -> $c"
  case "$c" in 2*) ;; *) FAIL_A=$((FAIL_A+1));; esac
done
log "Phase A done: $FAIL_A failures"

log "=== Phase B: real AI chat turns (widget path) ==="
PUB=public-demo
VIS="loadv2$(date +%s)"
SESS_JSON=$(curl -s -X POST "$BASE/api/widget/$PUB/session" -H 'Content-Type: application/json' -H "Origin: $BASE" -d "{\"visitorId\":\"$VIS\"}")
TOKEN=$(echo "$SESS_JSON" | grep -o '"sessionToken":"[^"]*"' | head -1 | cut -d'"' -f4)
CONV=$(echo "$SESS_JSON" | grep -o '"conversationId":"[^"]*"' | head -1 | cut -d'"' -f4)
log "sessionToken len: ${#TOKEN}"
AI_FAIL=0
if [ -n "$TOKEN" ]; then
  i=0
  for q in "مرحبا، ما هي ساعات عمل المتجر؟" "هل يوجد شحن لجدة؟ وكم تستغرق المدة؟" "أريد إرجاع طلب، ما هي سياسة الإرجاع؟" "هل عندكم خصومات على الطلبات الكبيرة؟"; do
    i=$((i+1))
    BODY="{\"visitorId\":\"$VIS\",\"sessionToken\":\"$TOKEN\",\"message\":\"$q\""
    [ -n "$CONV" ] && BODY="$BODY,\"conversationId\":\"$CONV\""
    BODY="$BODY}"
    c=$(curl -s -N -X POST "$BASE/api/widget/$PUB/message" -H 'Content-Type: application/json' -H "Origin: $BASE" -d "$BODY" -o /tmp/ai2-$i.txt -w "%{http_code}" --max-time 90)
    bytes=$(wc -c < /tmp/ai2-$i.txt)
    log "  AI turn $i -> $c (${bytes}B)"
    [ "$c" != "200" ] && AI_FAIL=$((AI_FAIL+1))
    sleep 3
  done
else
  log "  !! no session token — AI turns skipped"; AI_FAIL=1
fi
log "Phase B done: $AI_FAIL failures"

log "=== Phase C: anon sampling every 60s for 8 min ==="
read a pid <<< "$(anon_kb)"; base_pid=$pid
for m in $(seq 0 8); do
  [ "$m" -gt 0 ] && sleep 60
  read a pid <<< "$(anon_kb)"
  mb=$((a / 1024))
  note=""
  [ "$pid" != "$base_pid" ] && { note=" (WATCHDOG RESTART: $base_pid -> $pid)"; base_pid=$pid; }
  health=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "$BASE/api/health")
  home=$(curl -s -o /dev/null -w "%{http_code}" --max-time 20 "$BASE/")
  log "  t+${m}m anon=${mb}MB health=$health home=$home$note"
  curl -s -b "$JAR" -o /dev/null "$BASE/api/notifications"
done
log "=== VALIDATION COMPLETE: A_fail=$FAIL_A B_fail=$AI_FAIL ==="
