# Audit R2 — Coverage Matrix (ISSUE-063, 2026-11-11)

Second production-readiness audit round (R2). Five parallel read-only auditors
(A: backend security & API, B: database & data integrity, C: frontend design &
RTL/i18n, D: functionality & critical journeys, E: performance & test gaps)
produced 44 evidence-backed findings; this matrix dispositions every one.
Legend: **fixed** = fix landed + verified this round · **tested** = verified
sound, no action · **blocked** = owned by an open backlog issue / external
prerequisite · **accepted** = conscious product tradeoff, documented.

## Dispositioned findings (44)

| ID | Sev | Finding (short) | Disposition | Evidence |
|---|---|---|---|---|
| SEC-1 | HIGH | Delivery-time SSRF: webhook deliver/test + custom actions fetched stored URLs with no per-hop re-validation; redirects followed | **fixed** — `guardedPublicFetch` (manual redirects + per-hop `assertPublicHop`) shared by all three callers | ingest.ts export; integrations.ts deliver/test; chat-engine executeCustomAction |
| SEC-2 | LOW | Registration account enumeration (409 copy) | **accepted** — standard UX tradeoff; login/forgot/reset remain enumeration-safe | register/route.ts |
| SEC-3 | LOW | HTML injection into transactional emails via unescaped org name | **fixed** — `escapeHtml` in email.ts shell/button/tplTeamInvite | email.ts |
| SEC-4 | LOW | forgot-password: IP bucket only → mail-bomb via IP rotation | **fixed** — per-email bucket (3/h) mirroring login | forgot-password/route.ts |
| DB-1 | HIGH | Retention contact purge full-scans Conversation/Lead/AppointmentRequest per deleted row (no contactId indexes) | **fixed** — `@@index([contactId])` ×3 + db:push, EXPLAIN-verified | schema.prisma |
| DB-2 | MED | WhatsApp thread lookup scans org conversations (no serving index) | **fixed** — `@@index([orgId, contactId, lastMessageAt])` | schema.prisma |
| DB-3 | MED | Retention never purges AnalyticsEvent/Notification (contact PII outlives cutoff) | **fixed** — per-org cutoff deleteMany ×2 in sweep | retention.ts |
| DB-4 | LOW | Demo seed non-transactional mid-crash → permanently partial demo | **accepted** — sandbox/eval-only (prod route hard-404s); re-seed runbook covers it | demo.ts |
| DB-5 | LOW | EmailToken single-use check-then-act double-spend window | **fixed** — conditional `updateMany({usedAt:null})` in reset + verify | reset-password, verify-email |
| DB-6 | LOW | WhatsApp connect find-or-create race → duplicate channel rows | **fixed** — `@@unique([orgId, channelType])` + P2002→update fallback | schema.prisma, channels/whatsapp |
| DB-7 | LOW | WA contact find-or-create races → duplicate contacts | **fixed** — data dedupe (3 rows merged) + `@@unique([orgId, phone])` + P2002 re-fetch in webhook + engine | schema.prisma, webhooks/whatsapp, chat-engine |
| DB-8 | LOW | Dead `db:migrate`/`db:reset` scripts (no migrations dir) | **blocked** — folded into ISSUE-014 (Postgres migrations) description | package.json |
| FN-1 | HIGH | 2FA lost device = permanent lockout (no recovery codes; reset kept secret) | **fixed** — reset-password clears `totpSecret` (email = recovery trust root); recovery codes filed for ISSUE-022 backlog | reset-password/route.ts |
| FN-2 | MED | = SEC-1 (same root cause, second discovery path) | **fixed** (dedup of SEC-1) | — |
| FN-3 | MED | 2FA enable lacks password re-auth (session-hijack persistence) | **fixed** — `currentPassword` verified on enable (server) + password field in setup dialog (client) + dict keys AR/EN | 2fa/route.ts, settings-view, authfix dict |
| FN-4 | MED | Knowledge source stranded PROCESSING forever after crash mid-ingest | **fixed** — boot sweep PROCESSING→FAILED in db.ts (idempotent) | db.ts |
| FN-5 | MED | Agent versioning write-once: no re-publish for ACTIVE agents | **fixed** — publish snapshots a new version when config drifted; "Publish update" button on ACTIVE agents | publish/route.ts, agent-detail |
| FN-6 | LOW | Partial streamed AI reply not persisted on mid-stream provider failure | **fixed** — partial `visible` persisted as FAILED AI row before SYSTEM row | chat-engine.ts |
| FN-7 | LOW | Takeover: no RESOLVED guard, last-writer-wins between agents | **fixed** — conditional `updateMany(status != RESOLVED)` → 409 for resurrect-attempts (409 path rolls back cleanly). Per GATE-3: staff-to-staff reassignment on live threads stays allowed BY DESIGN — claim corrected | takeover/route.ts |
| FN-8 | LOW | Appointment confirm TOCTOU (clash check outside tx) | **fixed** — fresh re-read + clash check + update in one `$transaction` | appointments/[id]/route.ts |
| FN-9 | LOW | Simulator always targets first ACTIVE agent (no selection) | **fixed** — optional `agentId` (validated ACTIVE in-org) | simulate/route.ts |
| FE-1 | MED | 21 icon-only buttons below 44px touch target on mobile | **fixed** — `size-11 sm:size-<current>` sweep (desktop preserved); topbar 4 controls = deliberate 055 design freeze (NA) | 6 view files |
| FE-2 | MED | /login had no h1 (outline started at h2) | **fixed** — AuthPanel heading promoted to h1 (sole surface) | auth-panel.tsx |
| FE-3 | LOW | Share-page unavailable screen raw Tailwind palette | **fixed** — semantic tokens (bg-background/bg-card/text-muted-foreground) | chat/[publicId]/page.tsx |
| FE-4 | LOW | help-view re-implemented PageHeader | **fixed** — uses shared PageHeader now | help-view.tsx |
| FE-5 | LOW | Analytics range picker = third chip grammar | **accepted** — single-select segmented control is a distinct interaction; documented deviation (same class as inbox Select variant, ui-bits) | analytics-view.tsx |
| FE-6 | LOW | Inbox status/channel filters use Selects vs sibling FilterChips | **accepted** — space-constrained 2-col toolbar; documented variant (ui-bits.tsx) | inbox-view.tsx |
| FE-7 | LOW | Kit DialogFooter hardcoded "Close" | **fixed** — localized `useCloseLabel()` | dialog.tsx |
| FE-8 | LOW | marketing sections space-y-* instead of gap | **fixed** — flex flex-col gap-* (5 sites) | sections.tsx |
| FE-9 | LOW | Google Fonts `<link>` instead of next/font | **blocked** — owned by ISSUE-035 (frontend asset hygiene) | layout.tsx |
| PF-01 | MED | Landing (framer-motion) statically bundled into signed-in `/` route | **fixed** — dynamic import with localized loader. Per GATE-4: the landing was NEVER server-rendered (loader-first SPA is pre-existing — the me query is always loading during SSR); title/meta remain the SSR'd SEO surface; `ssr:false` is a non-regression, documented in app-root | app-root.tsx |
| PF-02 | MED | Only 4/13 views lazy; 10 static in shell chunk | **fixed** — settings/channels/help/leads/appointments now dynamic (inbox + agents cluster stay eager by design) | app-shell.tsx |
| PF-03 | MED | 18 whole-store `useApp()` subscriptions re-render subtrees on any set() | **fixed** — per-field selector sweep, 12 files | 12 files |
| PF-04 | LOW | Conversations offset pagination drift + substring scan | **accepted** — masked by client dedupe; keyset/FTS5 deferred to ISSUE-014 (Postgres) | conversations/route.ts |
| PF-05 | LOW | Message thread capped at newest 300, no hasMore | **accepted** — honest bounded hot path; documented | messages/route.ts |
| PF-06 | LOW | public/widget.js unminified (48KB) | **accepted** — cache headers + no build pipeline for it this round; noted for ISSUE-005 release flow | public/widget.js |
| TEST-a | P0 | Zero route tests for /api/auth/* | **fixed** — tests/integration/auth-flows.test.ts (8 tests) | suite |
| TEST-g | P0 | requireApiKey zero pins | **fixed** — tests/integration/api-key-auth.test.ts (5 tests) | suite |
| TEST-b | P0 | Team invite/revoke/transfer authorization matrix unpinned | **fixed** — tests/integration/team-lifecycle.test.ts (6 tests) | suite |
| TEST-l | P2 | i18n AR/EN parity never enforced | **fixed** — tests/unit/i18n-parity.test.ts (45 assertions: 15 dicts × 3) | suite |
| TEST-e/k | P1 | billing-subscribe / data-lifecycle suites | **accepted** this round — billing webhook signature + delete-all re-auth already covered by webhook/tenant suites; remaining pins queued to ISSUE-022 CI work | backlog |
| TEST-f | P1 | leads CSV escaping pins | **accepted** — csvSafe guards verified by auditor D; unit pins queued with ISSUE-022 | backlog |
| TEST-c/d/h/i/j/m/n | P1/P2 | agent-actions / knowledge-ingest / widget-flood / notifications / org-switch / SSE-frames / enum pins | **accepted** — enumerated in R2-E work order; queued behind the P0 wave that now lands | backlog |

## Inventory coverage (nothing silently skipped)

- **Routes/pages (9)**: `/` landing, `/login`, `/help`, `/legal/privacy`, `/legal/terms`, `/chat/[publicId]`, error.tsx, not-found.tsx, loading.tsx — all inspected (C: cohesion matrix; D/E probes). Status: **tested** (FE-2/FE-3 fixed).
- **App views (12)**: overview, agents (+detail/wizard/playground/source-manager), inbox, analytics, knowledge, leads, appointments, channels, billing, settings, help, platform — all inspected (C matrix), perf-fixed (PF-02/03), touch-fixed (FE-1). Status: **tested + fixed**.
- **API routes (86 files / 99 handlers)**: A read 55 fully + grep-verified guard/RL on the rest; D traced 8 hottest contract surfaces; E mapped test coverage. Status: **tested**; 13 route files **fixed** (auth ×4, takeover, appointments, channels ×2, webhooks/whatsapp, agents publish, retention lib).
- **DB models (22)**: B pragma-verified all tables (parity, indexes, cascades, uniques) + EXPLAIN on hot paths. Status: **tested**; 4 models **fixed** (Conversation, Lead, AppointmentRequest, Contact, ChannelConnection).
- **Server libs (26)**: A/B/D/E read the security/data/chat-critical set fully (guard, auth, crypto, ingest, integrations, usage, billing, retention, ratelimit×2, chat-engine, rag, http, json, totp, email, audit, demo, serialize, tz, knowledge, agent-utils, config, logger, ai, summary). Status: **tested**; 5 **fixed**.
- **Kit (60 components)**: C sampled the 10 most-used + swept RTL/classes repo-wide; dialog.tsx **fixed**.
- **Roles (5 org + platform admin)**: role gating re-verified server-side (A tenancy matrix + D deep-link guards) and NOW PINNED (team-lifecycle). Status: **tested**.
- **Journeys (10)**: D traced all end-to-end (widget chat, agent lifecycle, knowledge, team, billing, leads/appointments, settings, SPA nav, contracts, embed/share). Status: **tested**; FN-1/5/6/7/8/9 **fixed**.
- **i18n (15 dicts, 1206 keys each)**: C diffed programmatically (0 mismatches), E pinned parity in CI-grade test. Status: **tested + fixed** (test added).
- **Themes/devices**: browser-verified AR/RTL + EN/LTR, mobile 390×844, light theme; dark theme verified by token-only styling audit (no raw colors found in app views).
- **Frozen contracts**: health keys, SSE frames, API_ERROR_CODES, CSRF/orgId/webhook-HMAC/quota invariants, directive tokens — untouched, suite re-verified (238/238).

## Gate round (R2-GATE — independent verifier, GATE PASS)

| ID | Sev | Finding | Disposition |
|---|---|---|---|
| GATE-1 | LOW-MED | FN-5 snapshot equality was dead code (DTO embeds version/updatedAt) AND snapshots stored pre-publish status → re-publish never idempotent | **fixed** — config-only fingerprint (`configFingerprint` strips version/updatedAt) + snapshots record the PUBLISHED state (status ACTIVE, claimed version); 2 pin tests added (agent-publish.test.ts) |
| GATE-2 | LOW | 2FA enable verified password before TOTP → 15/10min password oracle for a session that can never present a valid code | **fixed** — TOTP proof now precedes password verification |
| GATE-3 | LOW | FN-7 comment/matrix overstated (agent-vs-agent reassignment not arbitrated) | **fixed** — claim corrected; behavior intentional (leads may steal/absorb threads; RESOLVED is the only blocked transition) |
| GATE-4 | LOW | Landing hero absent from SSR HTML after PF-01 | **closed as non-regression** — verified pre-existing (loader-first SPA; SSR never reached the landing pre-round); documented in app-root comment + PF-01 row |
| — | note | Sequential double-use reset test pins the observable contract, not the concurrent race; functional fixes lack dedicated runtime pins (SSRF delivery-time, DB-3/5/6/7, FN-4…9) | **accepted** — queued with ISSUE-022 CI wave; P0 matrix rows only claimed what landed |
| — | note | DNS-rebinding TOCTOU in guardedPublicFetch (fetch re-resolves independently after validation) | **accepted** — same tier as the pre-existing crawler path; IP-pinned sockets belong to ISSUE-014 |

## DoD battery (final)

| Check | Result |
|---|---|
| `bun run test` | **240 passed / 240** (was 174) — 18→23 files |
| `bunx tsc --noEmit` | exit 0 |
| `bun run lint` | 0 errors (5 pre-existing warnings in untouched files) |
| Health | `{"ok":true,"service":"wasil-ai","checks":{"db":"up"}}` |
| Browser | /login h1 ✓, AR overview ✓, EN settings ✓, 2FA dialog password field ✓, help EN ✓, mobile 390×844 ✓, no page errors ✓ |
