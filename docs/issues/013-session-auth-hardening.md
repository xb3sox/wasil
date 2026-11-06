---
name: "Session/auth hardening review"
id: "ISSUE-013"
labels: ["epic:security", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-013 — Session/auth hardening review

## Overview
Auth primitives were built incrementally and are largely sound (scrypt passwords,
SHA-256 token-at-rest, CSRF proof inside every guard, 30d sliding + 90d absolute
session cap) — this issue is an evidence-cited review that fixes the audited gaps,
decides the localStorage bearer fallback, and records a threat-model summary.
Evidence over assumption: verified facts below drive each work item.

## Current State & Identified Gap
- Cookie flags OK (verified, do not regress): dual-mode `cookieFlags()` — https →
  SameSite=None+Secure, else Lax (`auth.ts:107-116`), `httpOnly` always (:126-131).
- Session lifecycle OK: 30d sliding + 90d absolute cap (`auth.ts:17`,
  enforcement :205-210); `invalidateOtherSessions` revokes OTHER sessions on password
  change (`api/auth/password/route.ts:39`) and 2FA toggle (`api/auth/2fa/route.ts:55,65`).
- GAP 1 — bearer fallback unbounded: server accepts `Authorization: Bearer <session
  token>` on EVERY guarded route (`auth.ts:143-157`); client persists the token in
  localStorage (`wasil_token`, `src/lib/api.ts:26,49-57`) and sends it on all requests
  (:79-83). `next.config.ts` comments call this an XSS amplifier. It exists for embedded
  preview iframes where third-party cookies are blocked. Needs a decision: remove, bound
  (scope + lifetime), or replace with a per-context token.
- GAP 2 — role-change revocation: team role update / transfer-ownership routes do NOT
  call `invalidateOtherSessions` (verified absent in `api/team/role`,
  `api/team/transfer-ownership`) — a demoted user's existing sessions stay live.
- GAP 3 — 2FA completeness: routes exist (`/api/auth/2fa`, `totp.ts` exports
  generate/verify/otpauthUri); audit that disabling REQUIRES a valid TOTP confirm and
  recovery path is documented.
- CSRF proof on every guard verified (`guard.ts:62,88,98`); orgId always
  server-resolved (:65-71). 66/85 routes guarded; the rest are the public surface
  audited in ISSUE-012.

## Target Files & Path Scope
**Create:**
- `docs/security-threat-model.md` — trust boundaries, session lifecycle, bearer-fallback
  decision + XSS argument, public-surface pointer to ISSUE-012's audit table.
**Modify:**
- `src/lib/server/auth.ts` and/or `src/app/api/auth/*` — implement the bearer decision
  (bound: e.g. only honored for the embedded-preview context, or short-TTL embedded
  token) OR remove it; whatever ships must keep the dashboard usable in preview iframes.
- `src/app/api/team/role/route.ts`, `src/app/api/team/transfer-ownership/route.ts` —
  session revocation on demotion/transfer (or explicit waiver with rationale).
- `DECISIONS.md` — bearer-fallback decision entry.
**Do Not Modify:**
- Password hashing (scrypt), token hashing scheme, cookie flag logic (verified correct),
  `guard.ts` CSRF enforcement (do-not-regress), CSP nonces (ISSUE-009), rate limiting
  (ISSUE-010), widget sessionToken mechanism (public widget ≠ dashboard auth).

## Detailed Technical Requirements
1. Bearer decision is IMPLEMENTED, not just recommended: pick remove / path-scoped /
   short-TTL-bound; document in DECISIONS with the XSS argument and the iframe
   compatibility story. After landing, localStorage holds no unbounded long-lived
   dashboard token (or the fallback is gone).
2. Role-change revocation: when a member's role is lowered (or ownership transferred
   away), invalidate their other sessions; the acting session and the affected user's
   current one may be kept only with rationale.
3. 2FA audit checklist in the threat-model doc: enable requires verified TOTP, disable
   requires valid TOTP confirm, secret stored encrypted (crypto.ts), recovery path
   documented (email reset flow) — fix anything that fails the checklist.
4. Cookie-flag audit table (all Set-Cookie sites: session, active-org, actions) goes in
   the PR — recording the verified flags, not changing them without cause.

## Implementation Constraints
- Do not break embedded preview iframes (same constraint as ISSUE-009's embeddability) —
  the bearer exists BECAUSE of them; test the preview panel after the change.
- Keep dual-mode cookie behavior (https → None/Secure) — browsers reject Secure/None
  over HTTP and that previously broke login (auth.ts:100-105 comment).
- Sandbox law: no `next build`/restarts beside the dev server (D18b).
- Out of scope: SSO/OAuth, password policy/hashing changes, CSP (009), rate limits (010),
  widget public-token design (already hash-at-rest, ISSUE-012 audited).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
curl -si -X POST http://localhost:3000/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"demo@wasil.ai","password":"demo1234"}' | grep -i 'set-cookie'   # audited flags visible
# CSRF re-proof: forged origin → 403
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/api/auth/logout \
  -H 'Origin: https://evil.example' \
  -H 'Cookie: wasil_session=x' ; echo "expect 403"
rg -n 'wasil_token' src/lib/api.ts   # confirm the stored token matches the decision implemented
```

## Acceptance Criteria
- [ ] Bearer fallback decided AND implemented (removed / bounded / replaced); DECISIONS
      entry records the XSS argument; preview-iframe flow still works (manual check).
- [ ] Role demotion / ownership transfer revokes the affected user's sessions, or the
      waiver is written with rationale in the threat-model doc.
- [ ] 2FA checklist passes end-to-end (enable → disable requires TOTP) — evidence in PR.
- [ ] Cookie-flag audit table in PR matches the verified state (or fixes a found defect).
- [ ] `docs/security-threat-model.md` committed; `bun run lint` 0 errors · typecheck 0.

## Context & Hints for AI Agents
- The preview iframe is the same app served inside a panel — cookie partitioning, not
  path authorization, is what the bearer works around; a path-scoped bound must account
  for which API paths the iframe shell actually calls.
- If you bound the bearer with a TTL, remember the 90d absolute cap logic (auth.ts:17)
  and sliding refresh only touch DB sessions — an embedded token needs its own expiry
  story or it silently outlives the session. Removing it outright breaks the preview
  panel silently (cookies are dropped, not erroring) — verify the panel, not just curl.
