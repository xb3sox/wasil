---
name: "Repository excellence — audit, remediation & handoff"
id: "ISSUE-115"
labels: ["epic:repo-governance", "production-grade", "priority:high"]
depends_on: []
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-115 — Repository excellence: audit, remediation & handoff

> **Status: CLOSED** — user directive: full-repo coordinated audit
> (architecture, security, dead code, dependencies, documentation) with
> remediation of verified root causes, minimal targeted changes, evidence-based
> verification, and an independent final review. Baseline: clean tree @
> `2582d32`, verify 392/2 todo green pre-change; post-change identical.

## Problem

Post-ISSUE-114 the docs surface is streamlined, but the codebase still carries
verified dead code (never-wired modules, orphan exports, unused UI primitives),
~30 unused npm dependencies, a divergent second CSP definition in
`next.config.ts` (silent `unsafe-inline` fallback if the middleware is ever
narrowed), raw session tokens echoed in auth response bodies, and stale facts
in README/AGENTS/runbooks (wrong demo credential, wrong stack/preset names,
phantom heap cap, phantom dict count).

## Audit method (evidence-first)

Two parallel read-only auditor agents:
- **R1-a dead-code & docs-accuracy**: full import-graph resolution (233
  targets, incl. tests/scripts/registry/examples), per-file importer counts,
  registry-shipped vs app-orphan separation; doc claims checked against
  reality line-by-line.
- **R1-b security & config hygiene**: secrets scan (tracked + git history),
  auth/session/CSRF/rate-limit review, CSP liveness verified against the
  running server, dependency risk, config footguns.

## Changes

- [x] **Delete dead code**: `src/lib/server/sentiment.ts` (never wired since
      creation; only archive references), 6 unused UI primitives
      (`aspect-ratio`, `drawer`, `menubar`, `navigation-menu`, `pagination`,
      `slider` — zero importers, not registry-shipped), 4 orphan exports
      (`recordUsage`, `parseJsonSafe`, `fmtCompact`, `fmtTime`) + the orphaned
      `parseJson` import in ai.ts.
      KEPT `src/lib/server/storage.ts` — ISSUE-015 (open) documents it as the
      planned object-storage interface.
- [x] **CSP single source of truth**: removed the stale CSP entry from
      `next.config.ts` securityHeaders (middleware + `src/lib/csp.ts` own the
      header — live-verified: served CSP is the middleware's; removes the
      silent `unsafe-inline` fallback if the middleware is ever narrowed).
- [x] **Auth hardening**: dropped raw session `token` from login/register/
      demo-login response bodies (unused by the cookie-only client — D30
      spirit; test repinned to assert token ABSENCE); gated `cookieFlags()`
      on `TRUST_PROXY` (default true — zero behavior change behind the
      gateway, aligns with the F-05 clientIp() trust model).
- [x] **Dependency purge — 30 packages**: 25 individual `@radix-ui/react-*`
      (shadowed by the unified `radix-ui` package; kept only `react-direction`
      + `react-slot` which have direct importers), `uuid`, `@reactuses/core`,
      `shadcn` (CLI invoked via bunx per docs), `sharp` (no `next/image`
      usage anywhere), `vaul` (sole consumer `drawer.tsx` deleted).
      `bun install`: "Removed: 30".
- [x] **Repo hygiene**: removed empty `mini-services/` dir + stale references
      (README structure, tsconfig exclude, constitution A4 reword).
- [x] **Doc truth pass**: README demo credential fixed (`admin@wasil.ai` →
      `workspace-admin@wasil.ai` — the seeder deletes the old row; login page
      shows the new persona), stack preset name (New York → radix-nova),
      watchdog section rewritten (V8 heap cap no longer exists — standalone
      artifact serving; rotation is `dev.log.1`), `docs/api/` row added to the
      README docs table (readiness-checklist §7 claimed a link that didn't
      exist), AGENTS dict count 15→18, registry catalog name
      (animated-grid-pattern → shimmer-button), readiness-checklist D34→D35,
      memory-pressure runbook diagnostic updated, constitution CSP pointer
      fixed to `src/lib/csp.ts`.

## Done when

- [x] All changes above landed with conventional commits
- [x] `bun run verify` green — 392 passed / 2 todo, lint 0 errors, tsc 0
      (identical to pre-change baseline)
- [x] `bun run i18n:check` 1662=1662 · `bun run tracker:verify` PASS ·
      `bun run mission:reconcile` no-drift
- [x] Browser QA on :3000 — landing AR/EN, demo-login golden path (validates
      the token-free auth responses end-to-end: httpOnly `wasil_session`
      cookie set, dashboard renders), app AR+EN 1440, mobile 375/390 zero
      horizontal overflow, public widget route clean — zero page errors;
      CSP single-source live-verified. Evidence: `audit/issue-115-*.png` (6;
      the two 375 landing captures were re-shot fresh after the independent
      review caught duplicate mislabeled files)
- [x] Independent reviewer agent (no implementation involvement) inspected the
      complete staged diff (36 files) + re-ran every deterministic gate —
      APPROVE-WITH-NITS; all 4 nits fixed pre-commit (demoLogin stale token
      type in api.ts, 375 evidence re-capture, server-down.md dev.log.prev
      refs, bookkeeping counts). Follow-up logged: token-absence pin for
      register/demo-login bodies (P3).
- [x] Issue closed, CHANGELOG entries, mission stamp advanced

## Verification

- `bun run verify` (baseline recorded pre-change)
- `bun run i18n:check` · `bun run tracker:verify` · `bun run mission:reconcile --with-tests`
- Browser evidence in `audit/issue-115-*.png`

## Do Not Modify

- `.zscripts/` (platform infra) · `db/custom.db` · `docs/archive/` (frozen) ·
  `src/lib/server/storage.ts` (ISSUE-015 contract) · public API shapes beyond
  the documented token-body removal
