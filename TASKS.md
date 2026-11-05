# Wasil AI — واصل AI — TASKS.md

Saudi-first Arabic AI-agent SaaS platform. Statuses: `[x]` done+verified, `[~]` done (verified via API/browser), `[B]` blocked (external), `[ ]` not implemented.

## P0 — Vertical slices

### SLICE A — Auth, organizations, onboarding
- [x] Email/password auth (scrypt hashing, httpOnly sessions, rate-limited login)
- [x] Multi-tenant organizations (membership, role model, active-org cookie, org switch)
- [x] Team invites (pending invites, token links, role change, revoke, entitlement-capped)
- [x] Onboarding checklist derived from real data (6 steps, persisted dismiss)
- [x] Demo login (`demo@wasil.ai` / `demo1234`) + demo dataset seeding (idempotent)

### SLICE B — Agent builder & configuration
- [x] 6-step no-code wizard (business → purpose → knowledge → personality → test → publish)
- [x] Agent CRUD + duplicate/publish/pause/resume/archive with audit trail
- [x] Publish validation gate (invalid config cannot be published)
- [x] Agent version snapshots on publish
- [x] Agent detail tabs: overview / playground / knowledge / instructions / actions / channels / settings
- [x] Streaming playground (SSE) with citations + suggestion chips

### SLICE C — Knowledge & RAG
- [x] Sources: TXT, MD, CSV, JSON, PDF (pdf-parse v2), DOCX (mammoth), public URLs (SSRF-guarded), FAQ pairs, pasted text
- [x] Pipeline: extract → normalize → chunk (750c/100o) → Arabic-aware TF-IDF embeddings → index
- [x] Status lifecycle (PENDING/PROCESSING/READY/FAILED) + actionable Arabic error messages
- [x] Reprocess + delete (cascades chunks; retrieval excludes non-READY)
- [x] Cross-lingual query expansion (EN → AR knowledge)
- [~] Ingestion is synchronous (sandbox scale) — background job queue deferred (recorded in DECISIONS)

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
- [x] Usage ledger (tokens, est. provider cost, billable units) + monthly allowance metering (Asia/Riyadh)
- [x] Server-side entitlement enforcement (agents/members/sources/messages) with graceful 429s
- [~] Plans + sandbox checkout (Trial/Starter/Growth/Business SAR) — clearly labeled sandbox
- [B] Live payments — requires Saudi PSP (Moyasar/PayTabs/Tap) credentials + webhook verification
- [B] ZATCA e-invoicing — legal/tax review pending (draft notices displayed)

### SLICE I — Mobile companion
- [x] Fully responsive web app (mobile inbox with pane navigation, touch targets, safe areas)
- [B] Native iOS/Android shells — cannot be built/published from this environment (no Xcode/Play toolchain, no store accounts)

### SLICE J — Marketing & administration
- [x] Arabic-first landing (hero + animated chat mock, differentiators, how-it-works, solutions, SAR pricing, FAQ, legal dialogs marked DRAFT)
- [x] Public demo agent wired to the landing page (real AI chat for visitors)
- [x] Settings: workspace, team, data controls (JSON export, destructive delete with typed confirmation, retention), audit log viewer

## Ops
- [x] OOM root-cause fix + self-healing, tuned by measurement: Turbopack cap 512MB + V8 heap 768MB; watchdog v4 anon guard 1.72GB @15s, 120s backoff, `dev.log.prev` forensics, post-restart pre-warm (DECISIONS D18/D18a); load validation harness `scripts/load-validate.sh` — 0 failures/0 OOM over 8min
- [x] Deployment 500 fixed at the source: production AUTH_SECRET auto-generated + persisted beside the DB; APP_URL enforced only with email configured (DECISIONS D19); `.env.example` recreated/annotated — live deployment needs one redeploy
- [x] Docs aligned to the default tech stack: README (name/stack/scripts/structure/watchdog), `.env.example`, `package.json` identity (`wasil-ai` 1.0.0 + lock sync), Dockerfile

## Verification (executed)
- `bunx tsc --noEmit` → 0 errors (project code)
- `bun run lint` → 0 errors (1 benign warning: Google Fonts link in App Router layout)
- API E2E (curl): auth/demo-login/me, agents CRUD, knowledge add (text/url/faq/upload), conversations + handoff actions, leads, appointments, analytics, usage, billing subscribe, channels + WhatsApp simulate, audit, onboarding → all 200 with correct tenant scoping
- Streaming E2E: widget + playground SSE — Arabic delta streaming verified char-perfect after decoder/line-buffering fixes
- Browser E2E (Agent Browser): landing → auth dialog → demo login → onboarding → inbox → escalation takeover → human reply → agent detail → playground → analytics → channels → mobile (390px, no overflow) → sign-out
- Round-8 E2E (curl): upload TXT → 201 READY (Arabic extracted) / `.exe` → 415; CSRF evil-Origin → 403, same-origin → passes; widget echo-resume → same thread, wrong token → fresh thread, poll right 200 / wrong 404; DB: 0 raw tokens, hash present; self-role-change → 403; SSE turn → usage settled with actual tokens
- Round-8 Browser E2E: URL sync (?view=… Back/Forward + refresh restore + agent deep link) → real UI file upload → جاهز row → playground chip focus/resize + no scroll-yank → settings dirty-guard (dismiss keeps edits, accept navigates) → takeover/resume-ai under CSRF gate → sign-out clears ?view → widget echo-verify handshake + grounded reply (450 ريال) + same-thread resume after reload → mobile 390px clean
- AI quality: grounded prices (450/120/890 SAR) match knowledge verbatim; English query answered in English; lead directive → lead row created; missing-info → honest fallback

## Blocked (external prerequisites)
- [B] TurboStarter Core Kit (license/repo unavailable in sandbox) → equivalent foundation implemented (see DECISIONS.md D1)
- [B] Meta WhatsApp production approval + credentials
- [B] Saudi payment provider credentials (Mada/Apple Pay settlement)
- [B] ZATCA-compliant invoicing (legal review)
- [B] App Store / Google Play publication
