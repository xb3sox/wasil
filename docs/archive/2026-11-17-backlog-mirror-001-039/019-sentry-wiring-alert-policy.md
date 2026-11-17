---
name: "Sentry wiring + alert policy"
id: "ISSUE-019"
labels: ["epic:observability", "agent-ready", "production-grade", "priority:medium"]
depends_on: ["ISSUE-018"]
assignees: []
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
