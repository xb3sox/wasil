# Runbook — memory pressure (anon guard, kernel OOM risk)

**Scenario:** the dev server's memory approaches the kernel kill zone; the watchdog's
anonymous-memory guard trips proactively, or the kernel OOM-killer fires first.
Constants live in exactly one place — read them, never trust memory:

```bash
rg -n "RSS_LIMIT_KB|BACKOFF_SEC" scripts/dev-watchdog.sh     # guard + backoff defaults
rg -n "turbopackMemoryLimit|max-old-space-size" next.config.ts package.json
```

Rationale, tuning evidence, incident history: D18 / D18a / D18b in
[`../decisions/DECISIONS.md`](../decisions/DECISIONS.md).

## The law (D18b, binding)

The kernel's OOM kill line **moves with total host pressure** — headroom measured on an
idle machine is not headroom. Therefore: **never run `next build` while the dev server is
up**; a co-resident build has caused kernel kills twice (D18b). If a build is required:
stop dev → build → restart dev.

## Symptoms

- `dev-watchdog.log` shows repeated guard trips / restarts within minutes.
- Latency spikes then a ~16s gap (controlled pre-warmed restart).
- `dmesg` shows `Killed process … next-server` (kernel got there first — bad).

## Diagnosis (read-only)

```bash
# 1. Current anonymous memory of next-server (the metric the OOM-killer acts on):
PID=$(pgrep -f next-server | head -1)
rg -o "^Anonymous:\s+\d+" /proc/$PID/smaps_rollup          # e.g. Anonymous: 1450000 kB
# Compare against RSS_LIMIT_KB read from the script above (KB). Do NOT use total RSS:
# file-backed Turbopack caches inflate RSS but are harmlessly evictable (D18).

# 2. Kernel kill history:
dmesg | rg -i "killed process" | tail -5

# 3. Restart cadence (looping guard trips?):
tail -30 dev-watchdog.log

# 4. Is anything co-resident stealing the kill line? (the #1 cause — D18b)
pgrep -af "next build|tsc|vitest" || echo "no co-resident heavy processes"
```

## Action

1. **[operator] Kill any co-resident build** (`kill <pid>` of the `next build` process —
   the dev server restarts cleanly afterwards; never the reverse order).
2. **[operator] If the guard loops without a co-resident build:** capture diagnosis
   output above, then restart the server once manually. If it immediately climbs again,
   stop and escalate with the evidence — do not raise `RSS_LIMIT_KB`: the guard must sit
   below the LOWEST observed kernel kill (D18a ladder).
3. **Do not** disable the watchdog, edit caps ad hoc, or "test" the kill drill here —
   drills are operator-run outside this sandbox.

## Verify

```bash
PID=$(pgrep -f next-server | head -1)
rg -o "^Anonymous:\s+\d+" /proc/$PID/smaps_rollup          # back near steady plateau
dmesg | rg -i "killed process" | tail -5                   # no new lines after the fix
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/health   # 200
```

For a full pass under load: `scripts/load-validate.sh` (dev server must be up; see D18
"Consequence (measured)" for the green profile).
