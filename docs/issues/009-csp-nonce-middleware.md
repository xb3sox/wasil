# 009 — CSP nonce hardening via middleware (drop unsafe-inline)

| | |
|---|---|
| **Epic** | EP3 — Security hardening |
| **Labels** | `security` `hardening` |
| **Priority** | P1 |
| **Estimate** | M |
| **Depends on** | — |

## Problem
`next.config.ts` ships `script-src 'self' 'unsafe-inline'` because Next's inline
bootstrap scripts need it; the comment itself records nonces "need a middleware
pass" as acknowledged debt. `unsafe-inline` turns the CSP into a speed bump for
XSS — and the same file notes the localStorage bearer fallback (issue 013)
amplifies that window.

## Context
- CSP lives in `next.config.ts` headers(); `'unsafe-eval'` is already dev-only (F-04 note)
- Intentionally no `frame-ancestors` — the app is embeddable (issue 025 owns that policy)
- No `src/middleware.ts` exists today; Next.js documents the nonce + middleware pattern
- Production-only change: dev CSP stays permissive so DX and the dev watchdog (D18) are untouched

## Acceptance criteria
- [ ] `src/middleware.ts` generates a per-request nonce and propagates it so Next injects it into its inline bootstrap scripts (documented Next CSP pattern)
- [ ] Production CSP: `script-src 'self' 'nonce-<...>' 'strict-dynamic'`; `'unsafe-inline'` dropped in production
- [ ] Dev CSP unchanged (permissive, `'unsafe-eval'` allowed) — no DX regression
- [ ] Core flows render and hydrate with zero CSP console errors: login, dashboard, chat, knowledge upload
- [ ] `next.config.ts` comments updated: nonce debt resolved, no-`frame-ancestors` rationale kept (025)
- [ ] Verified against a production build, not dev only

## Out of scope
- `frame-ancestors` / widget embed policy (issue 025)
- `style-src` nonces; CSP violation reporting pipeline (EP5)
- localStorage bearer fallback decision (issue 013)

## Verification
- `bun run lint && bun run typecheck`
- `curl -sI http://localhost:3000/ | grep -i script-src` → nonce + `strict-dynamic`, no `unsafe-inline` (production build run alone — D18b)
- Browser pass: no CSP violation entries in devtools console on the flows above

## References
- `next.config.ts` (headers + F-04 comment), DECISIONS D18, issues 013 / 025
