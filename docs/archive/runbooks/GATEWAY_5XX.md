# Runbook — gateway 5xx (which layer is broken?)

**Scenario:** users see 5xx / "Internal Server Error" through the gateway, but the app
itself may be fine. The gateway (Caddy) proxies to the app on `localhost:3000`; other
ports are selected via the `XTransformPort` query parameter (see `Caddyfile`).

**Probe model today:** one combined probe, `GET /api/health` — 200 + `checks.db:"up"`
when the DB answers, 503 + `checks.db:"down"` when it does not. Liveness/readiness split
is planned (ISSUE-020); until then, read the JSON payload to tell the two apart.

## Symptoms

- External/gateway URL returns 5xx; users report "Internal Server Error".
- Health may or may not answer when curled directly.

## Diagnosis (read-only) — decision tree

```bash
# A. Direct app probe (bypasses gateway):
curl -s http://localhost:3000/api/health ; echo            # JSON payload + status
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/health

# B. Through the gateway (the user-visible path):
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:81/
```

**Branch on the results:**

| Case | Direct health | Gateway | Meaning | Go to |
|---|---|---|---|---|
| (a) | **200** | **5xx** | App healthy → gateway path broken | this runbook, Action 1 |
| (b) | **503** (`checks.db:"down"`) | 5xx | App up, dependency (DB) down | [`DB_LOCKED_MIGRATION.md`](./DB_LOCKED_MIGRATION.md) |
| (c) | **000 / refused** | 5xx | Process dead | [`SERVER_DOWN.md`](./SERVER_DOWN.md) |

## Action

1. **Case (a) — gateway path:**
   ```bash
   pgrep -af caddy || echo "caddy not running"              # gateway process present?
   rg -n "reverse_proxy|:81|XTransformPort" Caddyfile        # expected route config
   ```
   **[operator]** If caddy is dead, restart the gateway process (sandbox infra — see the
   platform's caddy setup; the app does not own it). If caddy is alive but misrouted,
   compare `Caddyfile` against the running config; escalate config changes.
2. **Case (b)/(c):** follow the linked runbooks — do not restart the app for a DB
   failure; fix the dependency first.
3. **Escalate** if (a) persists with a healthy caddy config — the mismatch is
   infrastructure-side, outside this repo's control.

## Verify

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:81/                      # 200
curl -s http://localhost:3000/api/health | rg -o '"ok":\w+'                        # ok:true
```

Note: the health payload intentionally excludes version/uptime (fingerprinting — F-20
audit note in `src/app/api/health/route.ts`). Uptime monitoring is ISSUE-020's scope.
