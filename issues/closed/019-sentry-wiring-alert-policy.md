---
name: "Sentry wiring + alert policy"
id: "ISSUE-019"
labels: ["epic:observability", "agent-ready", "production-grade", "priority:medium"]
depends_on: ["ISSUE-018"]
assignees: []
github: ""
milestone: "v1.0-readiness"
---

# ISSUE-019 — Sentry wiring + alert policy

## Overview
Sentry is wired ad hoc and inert: no DSN is set, no release tagging, no source-map upload
strategy, no documented alert thresholds, and no proof events arrive end-to-end. Outcome:
a documented, CI-only source-map upload, consistent `SENTRY_RELEASE` (git sha), an alert
policy doc, and a verified server+client test event path — all without changing behavior
when the DSN is absent (dev/self-host stay clean).

## Current State & Identified Gap
- Server init: `src/instrumentation.ts:34-45` gates on `SENTRY_DSN`,
  `tracesSampleRate: 0.1`, environment from `NODE_ENV`; fully inert without DSN.
- Client init: lazy, only inside `src/app/error.tsx:31-39` when `NEXT_PUBLIC_SENTRY_DSN`
  is set — capture happens on route-error only, gated on the DSN being non-empty.
- CSP gate: `next.config.ts:25` appends `https://*.sentry.io` to `connect-src` only when
  `NEXT_PUBLIC_SENTRY_DSN` is set — enabling the client DSN silently changes the shipped CSP.
- `@sentry/nextjs ^11.10.0` already in dependencies; no `SENTRY_RELEASE`/org/project envs
  exist; no source-map upload step; `.env.example` has no Sentry entries documented.
- Build is standalone (`package.json` `build` copies `.next/standalone`) — sourcemaps need
  a build-time token, and tokenless builds must keep succeeding.

## Target Files & Path Scope
**Create:**
- `docs/observability/sentry.md` — source-map strategy, release tagging, alert thresholds
  (error rate/hour, p95 latency via traces, new-issue notifications: owners + where alerts
  land), and the test-event drill.
**Modify:**
- `src/instrumentation.ts` — add `release` (git sha via env `SENTRY_RELEASE`, set at boot)
  to `Sentry.init` when DSN present; no other behavior change.
- `src/app/error.tsx` — pass the same release value to client `Sentry.init` (:31-39 path).
- `.env.example` — document `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_RELEASE`,
  `SENTRY_ORG`/`SENTRY_PROJECT`/`SENTRY_AUTH_TOKEN` (CI-only, marked as such).
- `.github/workflows/ci.yml` — optional gated step (coordinate ISSUE-004): upload
  source maps only when secrets are configured; step must no-op cleanly without them.
**Do Not Modify:**
- CSP structure in `next.config.ts` (the DSN-conditional gate is correct — verify, don't
  rework; ISSUE-009 owns the CSP rewrite), `tracesSampleRate: 0.1`, retention sweeper in
  `instrumentation.ts`.

## Detailed Technical Requirements
1. Source-map strategy = build-time upload, **CI only** (D18b forbids local builds): the
   release pipeline (ISSUE-005 tags) or the CI build job (ISSUE-004) runs
   `sentry-cli sourcemaps upload` with `SENTRY_AUTH_TOKEN`; local/CI tokenless builds
   must succeed unchanged — the step is strictly additive and secret-gated.
2. Release tagging: `SENTRY_RELEASE` = git sha everywhere (server boot, client init, CI
   upload); naming consistent with the ISSUE-005 release/tag flow.
3. Alert policy doc: concrete thresholds with rationale (e.g. error-rate spike vs new
   issue), owner placeholder, and where alerts land; vendor wording kept factual.
4. Test event E2E: a dev-gated route (or script) throws on the server; client throws on a
   dev-gated page — both events land in the dashboard with correct release + environment.
5. Verify the CSP gate: with `NEXT_PUBLIC_SENTRY_DSN` set, pages load and events send
   with zero console `connect-src` violations; without it, shipped CSP is byte-identical
   to today.

## Implementation Constraints
- Sandbox rules (D18b): no `next build`, no dev-server restarts. Build-dependent checks
  (sourcemap upload, bundle presence) are verified in CI (ISSUE-004) — paste CI evidence.
- DSN stays unset in the sandbox; E2E test-event proof requires a temporary DSN in a
  non-sandbox environment — document the drill and its output in the PR.
- Out of scope: session replay, performance monitoring beyond the existing 0.1 sample
  rate, structured logs (ISSUE-018), CSP middleware (ISSUE-009).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
rg -n "SENTRY_DSN|SENTRY_RELEASE" src/instrumentation.ts src/app/error.tsx .env.example
rg -n "sentry.io" next.config.ts        # gate still conditional on NEXT_PUBLIC_SENTRY_DSN
git rev-parse --short HEAD              # sha = SENTRY_RELEASE source of truth
rg -n "sourcemaps|AUTH_TOKEN" .github/workflows/ci.yml   # upload step present, secret-gated
```

## Acceptance Criteria
- [ ] `docs/observability/sentry.md` exists: source-map decision (CI-only upload) with
      rationale, release tagging, alert thresholds, test-event drill.
- [ ] Server + client init share `SENTRY_RELEASE`; `.env.example` documents all Sentry vars.
- [ ] CI upload step added and green tokenless (no-op) on the PR; with secrets it uploads
      for the tagged release (evidence in PR when runnable).
- [ ] Server + client test events confirmed in dashboard with correct release/environment
      (drill documented in PR).
- [ ] CSP verified: events send with DSN set (zero `connect-src` violations); CSP unchanged
      when unset. `bun run lint` 0 errors · `typecheck` exit 0.

## Context & Hints for AI Agents
- `instrumentation.ts` register() runs on both runtimes — the Node-only guard (:17) must
  keep covering the Sentry init; don't move init into a module import that Edge pulls in.
- Client init is intentionally lazy in `error.tsx` (avoids shipping SDK JS to every
  visitor) — keep it lazy; do not add a client `sentry.client.config` init path.
- Pitfall: `SENTRY_RELEASE` read at boot means CI must inject the sha the running build
  was compiled from, not the deploy-time sha, if they can diverge — document the choice.
- Related: ISSUE-018 (requestId → Sentry fingerprint/tag), ISSUE-005 (release tags),
  ISSUE-004 (CI build job hosts the upload), ISSUE-009 (CSP owner).

---

## Steps executed (2026-11-16 close)
1. `SENTRY_RELEASE` (git sha via env) added to the server `Sentry.init`
   (`instrumentation.ts`), and `NEXT_PUBLIC_SENTRY_RELEASE` added to BOTH
   client init sites (`error.tsx` + `global-error.tsx` — the spec named
   error.tsx; global-error has the same lazy-init pattern and would
   otherwise group under a different release) (req 2).
2. `.env.example` documents `SENTRY_RELEASE`, the client twin, and the
   CI-only secrets block (`SENTRY_AUTH_TOKEN` / `SENTRY_ORG` /
   `SENTRY_PROJECT` — marked GitHub-repo-secrets, never runtime env).
3. ci.yml "Upload Sentry source maps" step in the verify job after Build:
   `bunx @sentry/cli sourcemaps upload --release ${{ github.sha }}
   .next/static`; strictly additive — no `SENTRY_AUTH_TOKEN` secret →
   skip line + exit 0, tokenless builds unchanged (req 1; coordinated as a
   single edit with ISSUE-004's restructure).
4. `docs/observability/sentry.md` created: wired-surface table, source-map
   strategy, release-tagging contract (sha everywhere, cross-ref ISSUE-005
   image tags), starting alert policy (error-rate spike w/ 7-day median,
   low-noise new-issue gate, p95 latency on money routes, release health)
   with rationale + landing channel + owner placeholder, and the §5
   test-event drill incl. the CSP byte-identical check (reqs 3–5).
5. CSP gate verified untouched and conditional at BOTH sites
   (`next.config.ts` + `src/lib/csp.ts`) — byte-identical when the public
   DSN is absent (verify-not-rework honored).

## Evidence
- Self-verification greps all green (recorded verbatim in the doc's
  self-verification section); `git rev-parse --short HEAD` = the release
  sha source of truth (d1e0332 at close).
- `bun run lint` 0E/20W · `tsc --noEmit` clean · ci.yml js-yaml parse OK.
- DSN-dependent claims are NOT made: no DSN in the sandbox → §5 drill never
  executed; sourcemap upload never executed; both recorded as
  implemented-not-verified residuals for the ISSUE-036 gate / first
  DSN-equipped deploy.

## Done when
- [x] sentry.md with source-map strategy, release tagging, alert
      thresholds + rationale + owners, test-event drill
- [x] release value wired server + client (both boundaries), env docs
- [x] CI sourcemap step present, secret-gated, tokenless no-op
- [x] CSP gate verified conditional/byte-identical (not reworked)
- [ ] E2E test-event proof with a real DSN — **left unchecked honestly**;
      drill documented in the doc, first post-DSN step

## Verification
- Greps + lint/typecheck + YAML parse (above). Live: first DSN-equipped
  deploy pastes §5 drill outputs; first secret-configured CI run pastes the
  upload step output.

## Honest residual
- Alert thresholds are starting values (documented rationale) — tuned with
  real signal after the first month; drill + upload evidence pending a
  real DSN/runner, flagged for ISSUE-036.
