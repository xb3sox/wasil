---
name: "Vitest infra + tenant-isolation/security regression suite"
id: "ISSUE-031"
labels: ["epic:testing-qa", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-031 — Vitest infra + tenant-isolation/security regression suite

## Overview
**Foundational enabler.** The repo has ZERO test infrastructure: no `test` script
in `package.json`, no vitest/jest/playwright devDeps, zero `*.test.*` files;
`tests/` holds only 3 docker smoke shell scripts. The entire security posture
(CSRF, tenant scoping, widget tokens, quota, HMAC, SSRF, uploads) was verified
once, manually, via curl rounds (TASKS.md:80-84). This issue converts that
posture into an automated regression suite so autonomous agents can refactor
anywhere in the codebase and *prove* they didn't break tenant isolation.

## Current State & Identified Gap
- No framework, no runner, no tests (verified: `package.json` scripts, lockfile).
- Verified behaviors that MUST become tests (file:line):
  CSRF same-origin proof (`http.ts:21-37`, evil-origin → 403 via `guard.ts:61-98`);
  org scoping resolved server-side only (`guard.ts:65-71`); widget session token
  hash-at-rest + wrong token → fresh thread (`session/route.ts`, `auth.ts:87`);
  quota 429/`QUOTA_EXCEEDED` (`usage.ts:63,82`, period calc Asia/Riyadh `:10`);
  webhook signature fail-closed (`billing/webhook:71-74` → 400;
  `webhooks/whatsapp:107-119` → 401/503); SSRF blocklist (`ingest.ts:227`
  `assertSafeWebhookUrl`); upload type allowlist (.exe → 415); self-role-change
  → 403 (guard role matrix).

## Target Files & Path Scope
**Create:**
- `vitest.config.ts` — bun-compatible vitest config (exclude `.next`, node).
- `tests/unit/*.test.ts` — pure-logic tests (see Requirements). Rationale: kept
  out of `src/` so Next's route/typechecking surface stays untouched.
- `tests/integration/*.test.ts` — route-handler tests invoking handlers as
  direct function calls (build a minimal `Request`; no HTTP server).
**Modify:**
- `package.json` — add `"test": "vitest run"` + `vitest` devDep (bun-compatible).
- `tsconfig.json` — only if `tests/` is excluded from include today.
**Do Not Modify:**
- `scripts/dev-watchdog.sh`, `scripts/load-validate.sh`, any `src/` production
  code (tests first — behavior fixes discovered go to follow-up issues),
  ISSUE-004's CI files (wiring happens there, cross-ref).

## Detailed Technical Requirements
1. Unit (no network, no DB): `normalizeArabic`/`cosine` (`rag.ts:23,90`);
   `parseJson`/`stringifyJson` (`json.ts`); `encryptField`/decrypt roundtrip
   AES-256-GCM (`crypto.ts:65-74`); `agent-utils` zod validators +
   `validateForPublish` + `assertAllowedOrigin`; `usage.ts` billing-period
   boundaries in Asia/Riyadh.
2. Integration/security (DB allowed, server spawn forbidden): CSRF evil-origin
   → 403; cross-org access → 403/404; widget wrong token → fresh thread;
   quota exceeded → 429; webhook HMAC tamper → 400 (billing) / 401 (WhatsApp);
   SSRF blocklist rejects private-IP webhook URLs; self-role-change → 403;
   upload `.exe` → 415.
3. Test DB: throwaway sqlite file per run via `DATABASE_URL=file:./db/test-*.db`
   override + `prisma db push` in globalSetup; **no prisma mocks** where avoidable.
4. Every test cites the behavior it pins in a comment (file:line of the source).

## Implementation Constraints
- Sandbox-safe: unit tests must not touch network; integration tests call
  handlers directly — nothing may require the dev server on :3000 or restarts.
- Deterministic: no real clock/external API dependence; AI/SDK calls are never
  exercised (stub at module boundary only where unavoidable, note it inline).
- Out of scope: CI wiring (ISSUE-004), E2E browser tests, load testing,
  fixing bugs the new tests expose (file follow-ups instead).

## Agent Self-Verification Commands
```bash
bun install            # after adding vitest devDep
bun test               # suite green, no server needed
bun run lint && bun run typecheck
ls db/test-*.db 2>/dev/null   # must be cleaned up by teardown
git diff --stat        # src/ untouched (tests-only change)
```

## Acceptance Criteria
- [ ] `bun test` exists and passes from a clean checkout in the sandbox.
- [ ] All 8 verified security behaviors (Requirement 2) pinned by tests.
- [ ] Unit suite covers rag/json/crypto/agent-utils/usage (Requirement 1).
- [ ] Throwaway sqlite per run; no prisma mocks in integration tests; no
      network in unit tests.
- [ ] `src/` production code unmodified; lint/typecheck still exit 0.
- [ ] README/docs note how to run tests (coordinate with ISSUE-008 if it lands
      first); ISSUE-004 cross-referenced for CI wiring.

## Context & Hints for AI Agents
- This is the highest-leverage issue in the backlog: every later refactor's
  safety net. Prefer pinning *current correct behavior* over idealized behavior.
- Vitest runs fine under bun; avoid jsdom-heavy setup — this suite is
  server-logic-first. Client component tests are a follow-up, not here.
- Importing route handlers directly works (they export `POST`/`GET` taking
  `Request`); use `new Request("http://localhost:3000/...")` with forged headers
  (`origin`, `x-forwarded-*`) — see `http.ts:21-37` for what the guard reads.
- Related: ISSUE-004 (adds `bun test` to CI), ISSUE-012 (webhook contract the
  tests pin), ISSUE-032 (strictness relies on these tests catching regressions).
