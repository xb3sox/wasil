# S-1 — ISSUE-013 Session/auth hardening — work record

## Outcome: COMPLETE (all work items + ACs)

## Decision summary

### GAP 1 — bearer fallback: REMOVED (D30)
- Empirical baseline first (agent-browser): clean login proved cookies ARE set and work in
  this deployment (`wasil_session` cookie == the localStorage `wasil_token` value — pure
  duplication), console loads on cookies alone. localStorage pre-change held `wasil_token`
  + `wasil_org_id`; cookies `wasil_session`, `wasil_org`, `wasil_lang`.
- Server: `readSessionToken()` in `src/lib/server/auth.ts` now reads ONLY the httpOnly
  cookie (bearer branch deleted; doc comments rewritten to point at D30). Cookie flags,
  CSRF, sliding/absolute caps, hash-at-rest untouched.
- Client: `src/lib/api.ts` — token persistence/sending deleted (authHeaders keeps only
  `x-active-org`, membership-validated server-side); one-time boot self-heal removes the
  legacy `wasil_token` localStorage key (lines 35-41). Login/register/demo responses keep
  their shape (token field now ignored client-side — residual recorded).
- Verified live: fresh login → console walks (overview/inbox/leads/settings) load real
  data; `agent-browser storage local` shows NO `wasil_token`; curl: bearer-only guarded
  call → 401, cookie call → 200; widget public endpoints still 200.
- Tests: 2 pins in session-management.test.ts (bearer→401 / same token as cookie→200);
  whole suite migrated to cookie-scoped auth (`helpers.ts` authHeaders + shim seeds the
  mocked cookie jar from the `cookie` request header — production-faithful).

### GAP 2 — role-change revocation (both routes + audit)
- `team/role/route.ts`: demotion (rank via canonical `ROLE_LEVEL`, expressed as
  `!roleAtLeast(new, current)` — guard.ts untouched) → `invalidateOtherSessions(target)`
  revokes ALL of the demoted user's sessions (they re-login into the new role). Actor's
  session untouched (self-change already 403). Lateral/promotion revokes nothing.
- `team/transfer-ownership/route.ts`: former owner's OTHER sessions revoked
  (`currentSessionTokenHash` kept); rationale recorded in-code + threat model (role
  re-resolves live per request; killing the actor's browser mid-confirmation adds nothing).
  New owner untouched. Both audit events gained `previousRole/demotion/sessionsRevoked`
  (role) and `sessionsRevoked` (transfer) metadata. Response shapes unchanged.
- Tests: new `tests/integration/team-session-revocation.test.ts` (3 tests) — demotion kills
  both target sessions + old cookie no longer authenticates + actor unaffected + audit
  metadata; promotion revokes nothing; transfer revokes owner's other sessions only.

### GAP 3 — 2FA checklist: ALL PASS, zero fixes needed
enable verifies TOTP BEFORE persist + password re-auth (2fa/route.ts:59-66); disable needs
valid TOTP vs stored secret (:74-77); secret AES-256-GCM encrypted (crypto.ts, "enc1:");
recovery = email reset CLEARS totpSecret + revokes all sessions (reset-password:53-58),
itself protected (1h single-use hashed token, double-spend-proof tx, per-IP/per-email
limits, enumeration-safe). Evidence table with file:line in threat model §5.

## Files changed
| File | Change |
|---|---|
| src/lib/server/auth.ts | bearer branch removed; comments updated (cookie-only) |
| src/lib/api.ts | cookie-only client; wasil_token self-heal; 401 handler cleanup |
| src/app/api/team/role/route.ts | demotion → revoke target sessions; audit metadata |
| src/app/api/team/transfer-ownership/route.ts | revoke former owner's other sessions; audit metadata |
| docs/security-threat-model.md | NEW — 7 sections, all claims cite file:line |
| docs/decisions/DECISIONS.md | D30 appended (bearer removal, XSS argument, iframe story, CHIPS residual) |
| tests/integration/team-session-revocation.test.ts | NEW — 3 revocation pins |
| tests/integration/session-management.test.ts | cookie-scoped headers + 2 bearer-removal pins |
| tests/integration/helpers.ts | authHeaders → cookie; comments |
| tests/integration/mission-route.test.ts | cookie-scoped headers |
| tests/setup/next-context.ts | mocked cookie jar seeded from `cookie` request header |

## Verification (exact)
- `bun run lint` → exit 0 — "✖ 20 problems (0 errors, 20 warnings)", zero findings in
  touched files (all warnings pre-existing no-console/react-hooks elsewhere).
- `bun run typecheck` → exit 0 (`tsc --noEmit`).
- `bun run test` → exit 0 — "Test Files 37 passed | 1 skipped (38)"; "Tests 354 passed |
  2 todo (356)".
- curl: login Set-Cookie `HttpOnly; SameSite=lax`; forged-origin logout → 403;
  bearer-only /api/auth/sessions → 401; same token via cookie → 200;
  widget/public-demo/config → 200.
- Browser (agent-browser): fresh login → console loads; walk inbox (conversations data),
  leads (lead rows), settings (org form) all render; `storage local` = only
  `wasil_org_id` (no wasil_token) after login AND after reload with a seeded stale token
  (self-heal proven). Cookies: `wasil_session` present.
- `rg -n 'wasil_token' src/lib/api.ts` → only self-heal lines 33 (comment), 37 (removal).

## Not completed / notes
- Nothing from the in-scope list left undone.
- iframe proof is the recorded same-origin-gateway argument (agent-browser cannot create
  cross-origin frames) — written into D30 + threat model §4 with the CHIPS residual.

## Adjacent risks noticed (report-only, NOT fixed)
1. Login/register/demo-login response bodies still carry the raw session token once
   (shape compatibility) — harmless now that nothing persists it, but droppable in a
   coordinated follow-up.
2. Dev-server RSS churn: watchdog restarted :3000 three times during the session
   (`dev-watchdog.log` 02:22/02:25 RSS > 1.8GB limit, 02:28 port unresponsive) —
   Turbopack recompile cycles under the sandbox memory cap; the server was down briefly
   between cycles (restarted per DoD once, watchdog the rest). Not caused by a code defect.
3. Bash-tool output in this sandbox mangles `[m` sequences (ANSI-stripper artifact): a
   CORRECT line like `ROLE_LEVEL[min]` renders as `ROLE_LEVELin]` via sed/rg/cat, which
   briefly looked like a corrupted guard.ts. Verified intact by hashing
   (`ROLE_LEVEL[min]` hash match) and by tsc/tests. Use Read/Grep tools, not bash, to
   inspect source; hashes over raw bytes for anything suspicious.
4. `tests/setup/next-context.ts` cookie parsing mirrors production for the hex tokens
   used (no exotic cookie values exercised) — acceptable, documented in threat model §7.

## Re-verification pass (2026-11-16, second S-1 session)

All shipped artifacts re-audited in the tree (no code changes were needed — the
implementation above is intact; this pass re-certifies it with fresh evidence).

- Artifacts confirmed present & line-accurate: auth.ts cookie-only readSessionToken
  (:155-159) + comment block (:139-154); api.ts self-heal (:33-41) + cookie-only
  authHeaders (:84-89); role/transfer revocations + audit metadata; 2FA route
  (:59-66 enable-proof-then-persist, :74-76 disable-verify, reset-password :53-58
  clears totpSecret + ALL sessions); DECISIONS.md D30; docs/security-threat-model.md
  (all 7 sections; every file:line spot-checked against source — all accurate).
- `bun run lint` → exit 0, "✖ 20 problems (0 errors, 20 warnings)"; zero findings in
  touched files (rg over lint output for auth.ts/api.ts/team routes/2fa/tests → none).
- `bun run typecheck` → exit 0 (tsc --noEmit).
- `bun run test` → exit 0 — "Test Files 37 passed | 1 skipped (38)"; "Tests 354 passed |
  2 todo (356)". Targeted: session-management.test.ts (8 tests) + team-session-revocation
  (3 tests) → 11/11 green.
- curl: login Set-Cookie `wasil_session=…; Path=/; Expires=…; HttpOnly; SameSite=lax`;
  forged-origin logout → 403; bearer-only /api/auth/sessions → 401; same token as
  cookie → 200; /api/widget/public-demo/config → 200 (out-of-scope surface intact).
- Browser (agent-browser, FRESH context — important): clean login demo@wasil.ai →
  console at `/` loads real data; walk overview (onboarding 4/6, KPIs) → inbox
  (6 conversations listed, /api/conversations 200) → leads (5 leads, table) →
  settings (org form + tabs) all render cookie-only. `agent-browser cookies` →
  `wasil_session` present; `agent-browser storage local` → ONLY `wasil_org_id`
  (no wasil_token). Self-heal re-proven: seeded stale `wasil_token` wiped on next boot
  (`storage local wasil_token` → null after reload).
- Test-flow note for future agents: do NOT click login before networkidle+hydration
  settle, and do NOT pre-seed stale tokens for the main flow (one flaky round here was
  a test artifact: pre-hydration click + seeded stale token triggered a
  logout-then-login race in an 8h-old browser context; a fresh context with a clean
  sequence passes deterministically).
