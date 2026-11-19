# Runbook — server down (process dead, watchdog recovery)

**Scenario:** the Next.js server process is gone or not answering; the gateway surfaces
"Internal Server Error". Expected self-healing: the watchdog detects death within one
poll interval and performs a controlled, pre-warmed restart (~16s to warm). Facts and
constants: see D18/D18b in [`../decisions/DECISIONS.md`](../decisions/DECISIONS.md) and
the header of `scripts/dev-watchdog.sh` (authoritative for its own semantics).

## Symptoms

- Gateway returns 502/504 or "Internal Server Error" for every route.
- `curl` to the app port fails (connection refused / 000).
- `pgrep -f next-server` is empty.

## Diagnosis (read-only)

```bash
# 1. Is the process there? Is the app answering locally (bypass the gateway)?
pgrep -af next-server || echo "no next-server process"
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/health   # 000 = dead

# 2. Watchdog alive? What did it do recently?
pgrep -af dev-watchdog || echo "watchdog NOT running"
tail -20 dev-watchdog.log            # restart decisions, backoff, grace messages

# 3. Crash evidence: previous boot's log (preserved on every restart), then current.
tail -30 dev.log.1 2>/dev/null | rg -i "error|kill|oom" || echo "prev log clean/unavailable"
tail -30 dev.log
```

**Interpret:** watchdog log shows a restart decision → it acted; long silence + dead
process → watchdog itself is down (go to Action step 2).

## Action

1. **[operator] If the watchdog is running:** do nothing for one poll interval — it
   restarts automatically and pre-warms hot routes. Verify (below) after ~20s.
2. **[operator] If the watchdog is NOT running:** start it detached (sandbox boot step),
   then verify:
   ```bash
   setsid -f bash -c 'exec scripts/dev-watchdog.sh'
   ```
3. **Escalate instead of acting** if `dev-watchdog.log` shows 3+ restarts in 10 minutes
   (backoff engaged) — that is a looping crash, not a one-off death → follow
   [`memory-pressure.md`](./memory-pressure.md).

## Verify

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/health   # expect 200
curl -s -o /dev/null -w '%{http_code} %{time_total}\n' http://localhost:3000/  # warm, sub-second
pgrep -af next-server                                                        # exactly one process
```

## Forensics

- `dev.log.1` = the log of the boot that died (watchdog v5.0 rotation); `dev.log` = current boot.
- Kernel OOM involvement: `dmesg | rg -i "killed process" | tail -5` → if present,
  continue with [`memory-pressure.md`](./memory-pressure.md).
