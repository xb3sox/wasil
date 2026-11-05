#!/usr/bin/env bash
# Wasil AI dev-server watchdog.
# Keeps the Next.js dev server alive: if port 3000 stops responding,
# it restarts `bun run dev` (detached) and logs the recovery.
# Intentional restarts by other processes are fine — watchdog only
# acts when the server is actually down.

LOG=/home/z/my-project/dev-watchdog.log
PROJECT=/home/z/my-project
URL=http://localhost:3000/

alive() {
  curl -s -o /dev/null --max-time 10 "$URL"
}

echo "[$(date '+%F %T')] watchdog started (pid $$)" >> "$LOG"

while true; do
  if ! alive; then
    # Grace period: server might be mid-restart / recompiling.
    sleep 5
    if ! alive; then
      echo "[$(date '+%F %T')] server down — restarting" >> "$LOG"
      setsid -f bash -c "cd $PROJECT && exec bun run dev > $PROJECT/dev.log 2>&1 < /dev/null"
      # Wait for boot before resuming checks.
      for _ in $(seq 1 12); do
        sleep 5
        alive && break
      done
      if alive; then
        echo "[$(date '+%F %T')] server recovered" >> "$LOG"
      else
        echo "[$(date '+%F %T')] ERROR: restart attempt did not come up" >> "$LOG"
      fi
    fi
  fi
  sleep 30
done
