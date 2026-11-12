# Audit R5 — Coverage matrix (frozen 2026-11-12)

Round 5: full production-readiness re-audit (ponytail mode — smallest
effective team, lean fixes). Three parallel read-only auditors on disjoint
scopes — **R5-A** (86 API route files + security/quota helpers: authz chain,
org scoping, role gates, quota, webhooks, AI containment, secrets/PII),
**R5-B** (business logic, state machines, money math, concurrency, data
integrity, CSV exports), **R5-C** (functional UX, a11y, performance,
hydration, i18n runtime) — followed by central verification of every finding
against the code, a fix pass, regression pins, live browser QA, and an
independent verifier that re-read the full diff and re-ran all checks.
Status legend: INSPECTED | TESTED | FIXED | BLOCKED | NOT EXECUTED | NOT
APPLICABLE.

## Findings & dispositions

| ID | Severity | Finding | Status | Fix location |
|---|---|---|---|---|
| R5A-1 / R5B-5 (dup) | HIGH | ADMIN could DELETE a fellow ADMIN's membership — F-17 peer-admin protection existed only on the role route; the strictly stronger destructive action was unguarded | FIXED + 2 pins | team/[id]/route.ts:23-27 |
| R5B-1 | HIGH | Queued chat turns read conversation state BEFORE the turn lock — a turn queued behind an escalating turn (or staff takeover) ran a full billed LLM reply on a suspended thread (streamed replies persist) | FIXED + queued-turn pin | chat-engine.ts:486-515 |
| R5B-2 | MEDIUM | Knowledge-source plan cap was check-then-act — N concurrent adds overshoot the cap (every sibling cap already transactional) | FIXED + cap pin | knowledge.ts:30-53 |
| R5B-3 | MEDIUM | Live Stripe plan change opened a NEW subscription and never cancelled the old one — S1 invoiced forever, ignored via the DB-1 superseded guard | FIXED (cancel_at_period_end, best-effort) | billing/webhook/route.ts:102-117 |
| R5C-1 | MEDIUM | Inbox resume-AI/resolve confirms closed optimistically — a lost 409 race looked like success; house contract (appointments precedent) = close on settle | FIXED + browser-verified | inbox-view.tsx |
| R5A-2 | LOW | Staff reply to a RESOLVED thread silently resurrected it — contradicted the takeover route's documented terminal-state guard | FIXED + 2 pins | conversations/[id]/messages/route.ts |
| R5A-4 | LOW | Legacy WhatsApp verify-token compare used plain `===` (deviation from the codebase timing-safe pattern) | FIXED | webhooks/whatsapp/route.ts:52-63 |
| R5A-5 | LOW | Widget daily session ceilings ticked before the echo-verify resume branch — idempotent resumes burned creation slots (NAT-office lockout) | FIXED | widget/[publicId]/session/route.ts |
| R5C-2 | LOW | Skip-link targets (`<main>`) not focusable — skip link scrolled but didn't move focus (WCAG 2.4.1, Safari/VoiceOver) | FIXED | app-shell.tsx:759, landing.tsx:62 |
| R5C-3 | LOW | Jump-to-latest buttons announced hardcoded English "Scroll to end" in the AR inbox + share chat (kit defaults leaked; playground call site was already correct) | FIXED (+sharepage dict key ar/en) | inbox-view.tsx, chat-client.tsx, sharepage.ts |
| R5C-4 | LOW | Knowledge add-source dialog not a `<form>` — Enter did nothing (sibling dialogs converted for exactly this) | FIXED | source-manager.tsx |
| R5C-5 | LOW | Widget color picker `role="radio"` without the ARIA radio pattern (arrow keys dead; adjacent Radix RadioGroup has it for free) | FIXED (role=group + aria-pressed) | agent-detail.tsx:1496-1509 |
| R5C-6 | LOW | 2FA enable dialog footer Cancel left the re-auth password + stale error populated on reopen (overlay/Esc path cleared both) | FIXED | settings-view.tsx:1802 |
| R5C-8 | LOW | Marketing footer navigated internal routes with full-page `<a>` instead of `<Link>` (full reload, theme/lang provider rebuilt) | FIXED | sections.tsx:676-698 |
| R5B-4 | MEDIUM | Inbound WhatsApp messages silently discarded (200 ack, no retry, no record) when org has no ACTIVE agent or is over quota | DEFERRED — product decision (which conversation/contact to attach on the no-agent path) + live impact gated on ISSUE-030; recommended fix recorded below | disposition only |
| R5A-3 | LOW | Staff-side LLM endpoints (summary, suggest-reply) unmetered by quota/trial gates (rate-limited 10/60s only) | DEFERRED — product decision (block staff tooling at quota? non-billable usage row for observability?); LOW practical exposure | disposition only |
| R5B-6 | LOW | Agent hard-delete cascades ALL of the agent's conversations + messages (schema-explicit; blast radius undocumented) | DEFERRED — tracked to ISSUE-046 UI delete-gating; schema change (SetNull) is a migration decision | disposition only |
| R5C-7 | LOW | Lint triage: 4 of 5 warnings legit (logger/dev-warn/crash-digest); layout.tsx Google-Font `<link>` → next/font migration is the one real candidate | DEFERRED — touches CSP/font-src + first paint; needs its own round with CSP re-verification | disposition only |

## Coverage & verification

| Area | Scope | Status | Notes |
|---|---|---|---|
| API routes (86 files) | full read + authz-chain matrix (auth → org scope → role → quota → validation) | INSPECTED | R5A clean-list: webhooks HMAC/replay, widget capability pairs, CSV formula safety, secrets-once, error funnel, CSRF chain, cron secret all verified OK |
| Chat engine + RAG + ingest | full read + queued-turn adversarial trace | FIXED | suspension guard now in-lock; injection containment (R3 pins) intact |
| Billing/webhooks/usage | full read + redelivery trace | FIXED | superseded-sub cancel after idempotency + stale-replay guards; reservation lifecycle untouched |
| Business workflows (agent lifecycle, conversations, team, org, knowledge, retention, exports) | 23 flows traced end-to-end | INSPECTED | 20 clean, 3 defects → fixed/dispositioned |
| App views + marketing + pages + kit | greps + targeted reads (RTL/R1-R4 themes excluded) | FIXED | 6 UX/a11y fixes |
| Regression pins | vitest: +2 team DELETE, +1 queued-turn, +2 reply-RESOLVED, +1 knowledge cap | TESTED | 259 → 265 tests, all green |
| DoD battery | lint 0 errors (5 known warnings), tsc exit 0, 265/265 | TESTED | verifier re-ran independently |
| Browser QA (live) | landing AR-RTL, /help nav (footer Link fix), demo login → app shell, inbox takeover → confirm dialog → close-on-settle → resume, mobile 390×844 AR/EN/dark | TESTED | /tmp/r5-*.png; console clean, no hydration warnings |
| Independent verification | fresh verifier: full diff re-read + adversarial challenge + re-ran battery | TESTED | VERDICT: READY (9/9 PASS, 1 PASS-WITH-NOTES → note fixed same round) |
| Docker/Postgres/Redis-load hardening | unchanged | NOT EXECUTED | carried residual from ISSUE-034/010 — needs real staging |
| LLM-level injection resistance | static analysis limits | NOT APPLICABLE | documented since R2 — inherently unprovable statically |
