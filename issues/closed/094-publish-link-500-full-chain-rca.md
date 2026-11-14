---
name: "Publish link 500 — full-chain root cause analysis (all repo hops verified healthy; failing hop is platform-side deploy)"
id: "ISSUE-094"
labels: ["epic:platform", "agent-ready", "priority:critical"]
depends_on: ["ISSUE-071"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-094 — Publish link 500: full-chain root cause analysis

## Overview

User report: "fix root cause of publish link not working when i publish
`https://wasil.space-z.ai/`". The URL returns the platform ALB error page
(HTTP 500, title "Failed") on **every** path (`/`, `/login`, `/api/health`,
`/favicon.ico`), with instant rejections (~35–45 ms — no warmup activity; the
edge has no healthy backend registered for this deployment).

Method: walked every hop the repository owns, reproduced the deployed runtime
locally with the **exact extracted tarball** the platform ships, and ran a
decisive env-precedence experiment. Every repo-owned hop verified healthy;
the failing hop is the platform-side upload → FC deploy/warmup → domain
binding, which the sandbox cannot observe, trigger, or repair (same
platform-side boundary already recorded in ISSUE-071).

## Evidence matrix (all commands executed 2026-11-14, sandbox)

| # | Hop | Verification | Result |
|---|-----|--------------|--------|
| 1 | Local app serving :3000 | `curl -I localhost:3000/` | 200 OK (production standalone, `bun server.js`, cwd `.next/standalone`, NODE_ENV=production) |
| 2 | Local gateway :81 → :3000 | `curl -I localhost:81/` | 200 OK (Caddy healthy, correct CSP headers) |
| 3 | Publish build | `/tmp/build_fullstack_1794672422/` + `.tar.gz` (16:08, 56 MB) | build.sh exit 0; tar intact — 3261 entries (`tar -tzf` OK) |
| 4 | FC bind-address killer (D23) | packaged `next-service-dist/server.js` | pinned: `const hostname = '0.0.0.0' \|\| '0.0.0.0'` — HOSTNAME ignore-fix present |
| 5 | Packaged DB | `db/custom.db` in tar; `PRAGMA integrity_check` via @libsql/client | present, `{"integrity_check":"ok"}` |
| 6 | start.sh FC-safety | read `.zscripts/start.sh` (platform-owned) | requires `/app/db/custom.db` → present in package; exports PORT=3000/HOSTNAME=0.0.0.0-default/DATABASE_URL before boot; mini-services dist empty → skips; execs Caddy with package Caddyfile (`:81 → localhost:3000`) |
| 7 | **Extracted-tarball boot test (FC-identical env)** | `tar -xzf` to fresh dir; `DATABASE_URL=file:<extracted>/db/custom.db PORT=3101 HOSTNAME=0.0.0.0 NODE_ENV=production bun server.js` | `✓ Ready in 109ms`; `/` 200, `/login` 200, `/robots.txt` 200 |
| 8 | Production config gate | `src/lib/server/config.ts` `assertProductionConfig()` | passes — APP_URL only required when RESEND_API_KEY set (not packaged); AUTH_SECRET auto-generated beside DB (D19) |
| 9 | External URL | `curl -w "%{http_code}" https://wasil.space-z.ai/` (×3 over 30 s) | 500 / 500 / 500 — instant, stable, all paths |

## Decisive experiment — packaged `.env` cannot break the deployed DB path

The standalone output ships `next-service-dist/.env` containing
`DATABASE_URL=file:/home/z/my-project/db/custom.db` (a path that does not
exist in FC). Tested with the exact packaged artifact:

```
DATABASE_URL=file:/tmp/fc-sim/db/FC-TEST-does-not-exist.db PORT=3100 bun server.js
```

Server created and used `FC-TEST-does-not-exist.db` (+ `.auth-secret` beside
it) — **process.env exported by start.sh wins over the packaged `.env`**
(standard @next/env precedence). In FC the exported
`file:/app/db/custom.db` (packaged, integrity-ok) is used. Phantom-DB risk:
ruled out experimentally.

## Root-cause verdict

**Facts:** every hop inside the repository's control is verified deploy-ready
(rows 1–8). The deployed edge returns an instant, stable 500 with no warmup
behavior (row 9) — the platform's ALB has no healthy FC instance bound to
`wasil.space-z.ai` at request time.

**Root cause:** the platform-side deployment hop — upload of the (verified
good) tarball → FC function start/warmup → health-check → domain binding —
is failing or was never completed for this publish. It runs entirely outside
the sandbox: no log surface, no trigger API, no repair path from here.
This matches the ISSUE-071 operator note ("the FC deploy step is platform-side
and cannot be triggered from the sandbox").

**Explicitly ruled out (with evidence):** standalone artifact missing/broken
(row 4, 7); packaged DB missing/WAL-tear/corrupt (row 5); start.sh fatality
paths (row 6); `.env` path override (experiment); production config gate
crash (row 8); local gateway/App misconfiguration (rows 1–2); transient
warmup (row 9 ×3 stable).

## Handoff for the operator (platform console only)

1. Re-run Publish once — a fresh build+deploy retries the failing hop.
2. If it still 500s: read the platform's deploy/publish logs for this project
   (FC function status, warmup result, upload result — visible only in the
   platform console). The instant-500 signature means "no healthy backend",
   not "app error".
3. If the platform reports the deploy healthy but the link still 500s, it is
   a domain-binding issue on the ALB (also platform-side).

## Measured, optional follow-ups (NOT applied — build cannot be run in-sandbox to verify)

- Standalone trace bloat in `next-service-dist/`: `node_modules/typescript`
  20 MB (zero runtime `require('typescript')` in server chunks — only
  path-string artifacts), `skills/` 1.7 MB (zero references in `src/` —
  boot-extracted agent skills traced in). A future `outputFileTracingExcludes`
  in `next.config.ts` could drop ~22 MB raw before compression. Deliberately
  deferred: any packaging change must be build-verified before it ships, and
  in-sandbox builds are banned (AGENTS.md / D18b). Compressed impact is small
  (~4 MB of the 56 MB tarball), so this is hygiene, not the deploy blocker.
- Packaged `next-service-dist/.env` is inert (precedence experiment) — left
  in place; removal would need a build-time hook (platform-owned build.sh)
  and is not worth the churn.

## Self-verification

- All row commands executed and pasted in-session; extracted-tarball boot
  test is the strongest available local proxy for an FC boot (same artifact
  bytes, same env contract, same bun runtime).
- The external 500 cannot be fixed from the sandbox — disclosed, not claimed
  fixed. Local serving + artifact correctness are the verified deliverables.
