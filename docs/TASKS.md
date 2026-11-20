# Wasil AI — واصل AI — TASKS.md

Saudi-first Arabic AI-agent SaaS platform. **Product-scope checklist** — statuses: `[x]` done+verified, `[~]` done (verified via API/browser), `[B]` blocked (external), `[ ]` not implemented.
Production-readiness backlog lives in `issues/` (gate = ISSUE-036) · fix history in `docs/archive/` · decisions in `docs/decisions/DECISIONS.md` · changelog in `docs/CHANGELOG.md`.

## P0 — Vertical slices

### SLICE A — Auth, organizations, onboarding
- [x] Email/password auth (scrypt hashing, httpOnly sessions, rate-limited login)
- [x] Multi-tenant organizations (membership, role model, active-org cookie, org switch)
- [x] Team invites (pending invites, token links, role change, revoke, entitlement-capped)
- [x] Onboarding checklist derived from real data (6 steps, persisted dismiss)
- [x] Demo login (`demo@wasil.ai` / `demo1234`) + demo dataset seeding (idempotent); demo workspace persistently labeled (FINAL-QA): org-switcher "مساحة تجريبية/Demo workspace" chip on every view + analytics sample-data caption

### SLICE B — Agent builder & configuration
- [x] 6-step no-code wizard (business → purpose → knowledge → personality → test → publish)
- [x] Agent CRUD + duplicate/publish/pause/resume/archive with audit trail
- [x] Publish validation gate (invalid config cannot be published)
- [x] Agent version snapshots on publish
- [x] Per-agent generation params honored in every turn (ISSUE-121: temperature clamped 0–2 + model selection — "auto" → platform default, concrete models honored by OpenAI-compatible providers; previously stored-but-never-read)
- [x] Agent detail tabs: overview / playground / knowledge / instructions / actions / channels / settings
- [x] Streaming playground (SSE) with citations + suggestion chips

### SLICE C — Knowledge & RAG
- [x] Sources: pasted text, FAQ pairs, public URLs + same-origin crawl (SSRF-guarded) — file upload (PDF/DOCX/CSV) NOT implemented (ISSUE-015 open; the earlier pdf-parse/mammoth claim here was wrong and is corrected by the ISSUE-121 audit)
- [x] Pipeline: extract → normalize → chunk (750c/100o) → Arabic-aware BM25/IDF index (ISSUE-121: replaced IDF-less TF-cosine; golden-set eval harness in tests/unit/retrieval-eval.test.ts)
- [x] Status lifecycle (PENDING/PROCESSING/READY/FAILED) + actionable Arabic error messages
- [x] Reprocess + delete (cascades chunks; retrieval excludes non-READY)
- [x] Cross-lingual query expansion (EN → AR knowledge)
- [~] Ingestion is synchronous (sandbox scale) — background job queue deferred (swap point isolated in the ingestion pipeline)

### SLICE D — Website chatbot & conversations
- [x] Embeddable vanilla-JS widget (`public/widget.js`) — scoped styles, RTL, mobile panel, persistence
- [x] Public config/session/message APIs (public ID only — zero secrets in snippet)
- [x] Origin allowlist enforcement, per-visitor rate limits, quota enforcement
- [x] Streaming SSE answers with citation metadata + directive scrubbing
- [x] Conversation + message persistence (visitor session resumable)

### SLICE E — Shared inbox & human handoff
- [x] Conversation list with search/filters (status, channel, agent) + 4s polling
- [x] Chat pane: visitor/AI/agent/note/system bubbles, citations, WhatsApp-sim badges
- [x] Handoff: escalation reasons, takeover (suspends AI), resume AI, resolve, assign-to-me
- [x] Internal notes (never sent to customers), lead panel, appointment panel per conversation
- [x] Inbox collaboration v1 (ISSUE-122): org label taxonomy [create/apply/remove, 7 token colors, 50/org + 10/conv caps, manager delete], conversation priorities [URGENT/HIGH/NORMAL/LOW + flag glyphs + server filter], assign-to-member/unassign [least-privilege assignees endpoint, VIEWER excluded, cross-org ids rejected] — all org-scoped, audited, AR+EN, RTL

### SLICE F — WhatsApp integration
- [x] Cloud API webhook route (GET verify handshake + POST ingestion, idempotent by provider message id, HMAC signature validation when `WHATSAPP_APP_SECRET` set)
- [x] Connection settings (PENDING + sandbox mode, missing-credentials inventory)
- [x] Inbound simulator through the exact production pipeline
- [B] Live sending/receiving — requires Meta app review, WABA, phone number ID, permanent token

### SLICE G — Leads, appointments, business actions
- [x] Deterministic, schema-validated actions: lead capture, appointment request, escalation
- [x] Leads CRUD + status workflow + assignment + notes + conversation link
- [x] Appointment requests with enforced status transitions (REQUESTED→CONFIRMED→COMPLETED…)
- [x] Model never confirms bookings — "طلب بانتظار تأكيد الفريق" language enforced by prompt

### SLICE H — Analytics, metering, billing
- [x] Analytics overview (totals, Riyadh-timezone day series, channel split, lead funnel, per-agent table) — all computed from persisted records
- [x] Analytics truth (ISSUE-123): first-response time [cohort = conversations created in range; per-conv first visitor msg → first AI/staff reply strictly after it — the AI greeting never counts; avg + median, honest null when unanswered], cited-answer rate [AI answers whose persisted meta.citations is non-empty; malformed-meta safe via json_valid guard; null at 0; FAILED partials excluded from the denominator — delivery failure ≠ knowledge failure], appointment lifecycle funnel [zero-filled REQUESTED→CONFIRMED→COMPLETED + CANCELLED/REJECTED exits, sums reconcile with totals], staff performance table [customer replies (notes excluded), distinct conversations, currently-assigned open workload; zero-activity members visible]; D12 ADR retracted via D12a (pdf-parse/mammoth were never installed)
- [x] Knowledge-gap mining (ISSUE-125): per-message raw escalation key on MessageMeta.escalationReason [language-independent, survives later escalations]; gaps surface in analytics overview [ungrounded OR INSUFFICIENT_INFO signals, delivered-only, non-PLAYGROUND, question-paired, 1000-row scan cap w/ honest capped flag] grouped under the retrieval-normalization law [orthographic variants merge]; الفجوات المعرفية card w/ inbox deep-link rows; R-1 review hygiene folded in [F1 validateForPublish blob bounds, F2 FAILED exclusion, F3 label TOCTOU 400, F4 eval-harness imports production query pipeline, F5 expansion dedupe]
- [x] Product journey funnel + growth funnels (ISSUE-110 PHASE 7): 12 funnel events (signup_completed, first_source_added, source_processing_failed, first_grounded_answer, agent_published, widget_installed, first_live_conversation, handoff_requested/accepted/completed, limit_reached, upgrade_started/completed) via best-effort emitAnalyticsEvent; tenant journey card on analytics (AR+EN) + /api/platform/funnels (platform-admin, demo orgs excluded, visit_to_signup honestly unavailable); FINAL-QA closed the coverage gaps — conversation_started gained a live writer, first_live_conversation is channel-neutral (widget/WhatsApp/API), limit_reached fires on route-level quota walls too
- [x] Usage ledger (tokens, est. provider cost, billable units) + monthly allowance metering (Asia/Riyadh)
- [x] Server-side entitlement enforcement (agents/members/sources/messages) with graceful 429s
- [~] Plans + sandbox checkout (Trial/Starter/Growth/Business SAR) — clearly labeled sandbox; three-state truth (sandbox/live/unavailable) with honest unavailable mode (no activation, no Stripe promise, sales-contact path — ISSUE-110 P3)
- [B] Live payments — requires Saudi PSP (Moyasar/PayTabs/Tap) credentials + webhook verification
- [B] ZATCA e-invoicing — legal/tax review pending (draft notices displayed)

### SLICE I — Mobile companion
- [x] Fully responsive web app (mobile inbox with pane navigation, touch targets, safe areas)
- [B] Native iOS/Android shells — cannot be built/published from this environment (no Xcode/Play toolchain, no store accounts)

### SLICE J — Marketing & administration
- [x] Arabic-first landing (hero + animated chat mock with browser chrome/tails/timestamps, proof chips band, visual-first bento — every feature tile demonstrates, build rail with per-step micro-mocks, four solution storefronts with per-vertical mocks + outcome chips, split comparison scorecard, metered pricing with PLANS-driven quota strips, quote-spread testimonials, closing chat exchange; copy ≈20% lighter with claim budgets enforced, editorial heads + varied rhythm beats; SAR pricing, FAQ, legal dialogs marked DRAFT)
- [x] Public demo agent wired to the landing page (real AI chat for visitors)
- [x] Settings: workspace, team, data controls (JSON export, destructive delete with typed confirmation, retention), audit log viewer

## Ops
- [x] OOM defense + self-healing dev server (watchdog v4.1, measured caps — DECISIONS D18–D18b) and production config auto-bootstrap (D19); docs aligned to the default tech stack (README, `.env.example`, `package.json`, Dockerfile)
- [x] Automated regression suite (ISSUE-031): vitest, green via `bun run test`

## Verification (executed)
- `bun run verify` → exit 0: 512 passed, 2 todo (vitest; refreshed 2026-11-20 with ISSUE-126 durable-queue suites [486 → 512, +26: 14 job-queue semantics, 7 outbox dispatch, 5 real-handler chat.turn/summary]; WA routing/replay suites now drive runWorkerTick instead of after-drains; earlier refreshes: ISSUE-125 knowledge-gap [465 → 486, +21], ISSUE-124 agent-rollback [448 → 465, +17], ISSUE-123 analytics-truth [441 → 448, +7], ISSUE-122 inbox-collab [423 → 441, +18], ISSUE-121 retrieval-eval [397 → 423, +26])
- `bunx tsc --noEmit` → 0 errors (project code)
- `bun run lint` → 0 errors (20 pre-existing warnings: no-console in scripts + 2 known)
- `bun run i18n:check` → 1743 AR = 1743 EN (ISSUE-125 knowledge-gaps strings [+10: gaps card title/note/empty/capped + 5 column labels + open action], 2026-11-20; earlier: ISSUE-124 version-history strings [+16])
- `bun run tracker:verify` → PASS (125 index rows incl. ISSUE-125, next-free ISSUE-126)
- API E2E (curl, rounds 1–10): auth/demo-login/me, agents CRUD, knowledge, conversations + handoff, leads, appointments, analytics, usage, billing, channels + WhatsApp simulate, audit, onboarding → all 200 with correct tenant scoping
- Streaming E2E: widget + playground SSE — Arabic delta streaming char-perfect
- Browser E2E (Agent Browser): ISSUE-110 pass (audit/mission-110/, 25 evidence files) — landing AR 375/1440, widget AR chrome, login 44px fields, wizard draft-resume golden path, analytics journey card (AR+EN), leads single-control rows, honest billing banner, inbox copy-aria + 44px note switch, Mission Control platform-admin gating + bidi token, toast top-center; FINAL-QA pass (audit/final-qa/) — dual-agent audit (zero P0s), demo chip AR/EN desktop + mobile drawer, analytics caption AR/EN light/dark/mobile, 375px inbox chat/details 44px touch targets DOM-verified with zero overflow, widget handshake → conversation_started live emission verified end-to-end; earlier pass: landing → demo login → onboarding → inbox takeover → playground → analytics → channels → mobile (390px) → sign-out
- AI quality: grounded prices (450/120/890 SAR) match knowledge verbatim; EN query → EN answer; lead directive → lead row; missing-info → honest fallback
- ISSUE-119 closeout QA: EN Accept-Language negotiation live post middleware→proxy rename (lang=en/ltr + cookie, zero AR flash), billing renewal date Gregorian in AR+EN ("1 ديسمبر 2026" / "1 December 2026" — was Hijri in browsers), overflow CLEAN 375+1440, zero page/console errors (audit/issue-119-*.png ×5)
- ISSUE-121 QA: live DB reindex to bm25-v1 verified (8/8 chunks, integer TF); widget golden paths post-migration — AR "كم سعر الشحن داخل الرياض؟" → grounded 20 ريالًا/24س with 6 inbox citations; EN "how much is shipping to my address in Riyadh?" → grounded 20 SAR via bilingual expansion; zero errors (audit/issue-121-*.png ×5)
- ISSUE-122 QA: inbox collaboration golden paths — label create "شكوى عاجلة" (red swatch) → apply → chip+dots visible in row accessible name; priority عاجل → flag glyph + toast; assign to نورة → toast + "(أنت)" on self + VIEWER excluded; server filters (priority/label → exactly 1 thread, unassigned excludes assigned); AR+EN light+dark, 375 mobile NO-OVERFLOW w/ details via ⋯ menu, zero console errors (audit/issue-122-*.png ×10)
- ISSUE-123 QA: analytics truth golden paths — FRT "1 د 15 ث / قياس من 6 محادثات" (pluralAr grammar), cited answers "100% — 8 من 8", appointment funnel "مطلوب 2 · مؤكد 1 · مكتمل 1" (4 sample rows seeded into the persistently-labeled demo org), staff table renders 5 demo members w/ roles + honest zeros; AR+EN light+dark 1440 + AR 375 mobile scrollWidth=375 (zero overflow), dir=rtl, zero page/console errors (audit/issue-123-*.png ×4)
- ISSUE-124 QA: agent version rollback golden path — publish v2 → edit instructions → publish v3 → history dialog [v3 الحالي, v2 selectable] → v2 diff [التعليمات العامة old/new] → استعادة → confirm → toast «تمت الاستعادة إلى الإصدار 2» → list refresh v4/v3/v2 → v4 no-diff; DB cross-check [version 4, snapshots 2,3,4, audit {fromVersion:3, restoredTo:2, newVersion:4}, instructions restored]; EN 1440 [Version history, GENERAL INSTRUCTIONS diff, Restore version 3]; AR 375 mobile scrollWidth=375 zero-overflow; dark; zero page/console errors (audit/issue-124-*.png ×8)

## Blocked (external prerequisites)
- [B] TurboStarter Core Kit (license/repo unavailable in sandbox) → equivalent foundation implemented (see DECISIONS.md D1)
- [B] Meta WhatsApp production approval + credentials
- [B] Saudi payment provider credentials (Mada/Apple Pay settlement)
- [B] ZATCA-compliant invoicing (legal review)
- [B] App Store / Google Play publication
