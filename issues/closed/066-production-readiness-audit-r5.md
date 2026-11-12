---
name: "Production-readiness audit R5 (3 auditors + independent verifier, ponytail mode)"
id: "ISSUE-066"
labels: ["epic:code-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-064", "ISSUE-065"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-066 — Production-readiness audit R5 (3 auditors + independent verifier)

## Overview

Fifth evidence-driven audit round (after R1/062, R2/063, R3/064,
R4/065), executed in **ponytail mode** (smallest effective team, lean fixes,
no duplicated work). Three parallel read-only auditors on disjoint scopes —
**R5-A** (all 86 API route files + security/quota helpers), **R5-B** (business
logic, state machines, money math, concurrency, data integrity), **R5-C**
(functional UX, a11y, performance, hydration) — produced 10 deduped findings;
the lead verified every finding against the actual code, fixed the 9 that had
clear root causes, and dispositioned 4 as product decisions (R5B-4, R5A-3,
R5B-6, R5C-7 — all recorded in `docs/archive/2026-11-12-audit-r5-matrix.md`).
An **independent verifier** re-read the full diff, challenged each fix,
re-ran the battery → VERDICT: **READY**. Its one cosmetic note (confirm-dialog
state surviving a conversation switch) was fixed the same round.

Headline: the R1–R4 surfaces (RTL, i18n, design system, authz core, quota,
webhooks, CSV safety, AI containment) held clean under fresh-eyes audit; the
defects found were concentrated in **one authz parity gap (team DELETE), one
engine race (in-lock suspension re-read), one non-transactional cap
(knowledge), one Stripe lifecycle gap (superseded subscription), one
terminal-state inconsistency (reply-to-RESOLVED), and six mechanical
UX/a11y issues**.

## Key fixes (with evidence)

- **R5A-1 (HIGH)** `DELETE /api/team/[id]` lacked the F-17 peer-admin guard —
  a plain ADMIN could erase another ADMIN's oversight (the role route already
  refuses the weaker demotion). Guard added, parity with `team/role`:
  `roleAtLeast(ctx.role, "OWNER") || membership.role !== "ADMIN"` else 403.
  Pinned ×2 (ADMIN blocked, OWNER allowed).
- **R5B-1 (HIGH)** chat engine: suspension state was read BEFORE the turn
  lock — a turn queued behind an `[[ESCALATE]]` turn (or staff takeover)
  re-evaluated the stale pre-lock row and ran a full **billed** LLM reply on a
  thread the visitor was told a human owns (streamed replies persist via the
  post-generation re-read). Fix: re-read `{status, handlingMode}` INSIDE the
  lock; §12 guard + RESOLVED-reopen both run on the fresh row. Pinned with a
  deterministic queued-turn test (turn A parks on a gate while holding the
  lock and escalates on release; turn B must yield `HUMAN_HANDLING`, never
  bill, never persist an AI row).
- **R5B-2 (MEDIUM)** knowledge-source cap was check-then-act; every sibling
  cap (agents/duplicate/api-keys/webhooks) is transactional. Count + create
  now share one `$transaction`. Pinned (TRIAL cap → 429, no overshoot row).
- **R5B-3 (MEDIUM)** Stripe plan change never cancelled the superseded
  subscription (double-billing forever). Fix: best-effort
  `cancel_at_period_end` after the idempotency + stale-replay guards.
- **R5A-2 (LOW)** staff reply to a RESOLVED thread resurrected it — flip is
  now conditional (`status != RESOLVED`) with 409, atomic with the message
  create (F-07 preserved); reopen goes through resume-ai like every other
  path. Pinned ×2 (409 + no row; 201 + flip control).
- **R5A-4/R5A-5 (LOW)** legacy WhatsApp verify-token compare now
  timing-safe; widget daily ceilings moved below the echo-verify resume
  branch (resumes no longer burn creation slots; burst limiter unchanged).
- **R5C (MEDIUM+LOW ×6)** inbox confirms close on settle (controlled dialogs
  + `preventDefault` + pending-disabled + `onSettled` close; state reset on
  conversation switch); `<main tabIndex={-1}>` on both skip-link targets;
  localized `endLabel` on inbox + share-chat jump buttons (new sharepage
  key ar/en); knowledge add-source dialog is a `<form>` (Enter submits);
  color swatches `role="group"` + `aria-pressed`; 2FA Cancel clears the
  re-auth password; footer internal links use `<Link>`.

## Dispositions (deferred, with recommended fixes)

- **R5B-4 (MEDIUM)** WhatsApp inbound silently dropped (200, no retry, no
  record) when no ACTIVE agent / over quota → persist the inbound message +
  SYSTEM row (or a notification) keyed by `providerMessageId` before the
  drop; needs a product decision on the no-agent attachment target. Live
  impact gated on ISSUE-030.
- **R5A-3 (LOW)** staff LLM endpoints unmetered → either a trial/quota gate
  or a non-billable `usageRecord` for observability.
- **R5B-6 (LOW)** agent delete cascade destroys transcripts → SetNull vs
  archive-gate is a schema/migration decision; tracked with ISSUE-046.
- **R5C-7 (LOW)** `next/font/google` migration for layout fonts → needs CSP
  `font-src` re-verification; next round.

## DoD evidence (all re-verified independently)

- `bun run lint`: 0 errors, 5 known warnings (untouched files).
- `bunx tsc --noEmit`: exit 0.
- `bun run test`: **27 files, 265/265 passed** (259 → 265, +6 pins).
- Browser QA (agent-browser): landing AR-RTL + skip-link, footer `<Link>`
  client-nav to /help, demo login → app shell (055 contract intact), inbox
  takeover → confirm dialog → close-on-settle → resume-AI, mobile 390×844
  AR/EN/dark screenshots (`/tmp/r5-*.png`), console clean (no hydration
  warnings).
- Independent verifier verdict: **READY** (9/9 PASS; its PASS-WITH-NOTES item
  — dialog state on conversation switch — fixed same round and re-battered).
