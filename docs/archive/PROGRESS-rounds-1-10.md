# PROGRESS — full session log (ARCHIVED)

> Frozen historical record of build/review rounds 1–10. Superseded by the concise
> changelog at `/CHANGELOG.md`. Decisions referenced here live in `/DECISIONS.md`.

# Wasil AI — واصل AI — PROGRESS.md

## Current phase
**Phase 20 (round-10: deployment 500 root-caused & fixed in source — production config auto-bootstrap; OOM defense tuned by measurement; full load validation green) — complete, browser-verified.**

## Round-10 (latest session) — issues found & fixed
Ops (P0):
1. **Deployed site (wasil.space-z.ai) returned "Internal Server Error" on every request** — reproduced locally by running the platform-built standalone artifact: the production config gate crashed instrumentation at boot (`APP_URL is required in production`, `AUTH_SECRET is required`) because the deploy runtime sets only `DATABASE_URL` and standalone `server.js` does not load `.env` files. Supplying the two vars to the SAME artifact made it serve 200s — env was the sole blocker. Source fix (DECISIONS D19): `resolveAuthSecret()` auto-generates + persists a per-deployment secret at `<db dir>/.auth-secret` (0600, build-phase guarded), and `APP_URL` is now enforced only when `RESEND_API_KEY` is set (`auth.baseUrl()` already falls back to the request origin). The live deployment needs one redeploy to pick this up.
2. **OOM defense tuned by measurement, not placeholders** (extends D18, see D18a): `turbopackMemoryLimit` 1.5GB→768MB→**512MB** (1.5GB rode the guard; 768MB still let a 12-route compile burst graze it), V8 heap `--max-old-space-size=1024`→**768MB**, watchdog v4 anon guard 1.75GB→**1.72GB @15s** (1.75GB tripped during normal full-dashboard browsing at 1.664GB). dmesg corrected the kill-line model: a GLOBAL OOM killed next-server at anon **1.848GB** — the line moves with host pressure, so the guard must sit under the lowest observed kill. Leak audit negative: 4 AI turns = +60MB anon, flatlined — bursts are lazy-release transients.
3. **Full load validation green** (`scripts/load-validate.sh`): 12 routes + 4 real Arabic AI turns + 8min sampling → 0 failed requests, 0 kernel OOM kills, anon stable 1.44–1.57GB; all 8 AI turns across the session 200 (one in-flight burst survived a watchdog restart via graceful shutdown); demo chat verified in-browser (real knowledge-base answer streamed).
4. **Sandbox redeploy recovery** — the deploy event killed dev server + watchdog; boot-time races (platform dev server vs deploy runtime both wanting :3000; a global OOM at boot) re-diagnosed; recovery runbook executed (fresh setsid boot + watchdog v4). `.env.example` recreated (lost in the redeploy).

Docs/meta:
5. README dev-ops + production-env sections rewritten with measured numbers; D18a + D19 appended to DECISIONS.md; `.env.example` annotated with the new auto-bootstrap behavior.

## Round-9 (previous session) — issues found & fixed
Frontend (P1):
1. **Chat feedback vanished on reload + double-rating** — the widget messages API never returned persisted `rating`/`ratingNote`, so hydrated thumbs rendered un-voted and users could re-rate. API now selects/maps both fields; the client hydrates thumbs (disabled, correct state, `aria-pressed`) and echoes a submitted note instead of re-opening the note form.
2. **Select dropdown checkmark overlapped item text** (both directions) — the indicator sat `start-2` while only trailing space (`pe-8`) was reserved; moved to `end-2`. Verified AR (trailing-left) + EN (trailing-right) via DOM geometry.

Frontend (P3):
3. **Pagination `sm:pl-2.5` physical class** — last real RTL leak found in the physical-class sweep; now `sm:ps-2.5`.
4. **Chatbase-parity re-verified** — API keys, webhooks, retrain, and the full essential-feature UI confirmed implemented and live (corrected an earlier audit claim that they were missing).

Ops (P1):
5. **Dev server randomly killed by the kernel OOM-killer** (4GB sandbox; users saw gateway "Internal Server Error" while the app was dead; dmesg: three kills at anon 1.59–1.99GB). Root-cause fix: `experimental.turbopackMemoryLimit` 1.5GB (Turbopack sheds caches instead of growing into the kill zone) + V8 heap cap (`--max-old-space-size=1024`). Backstop: `scripts/dev-watchdog.sh` v3 (DECISIONS D18) — 30s health checks, anon-memory guard at 1.75GB (total-RSS overcounts evictable file cache; two earlier guards — 2.3GB, then 1.85GB total — lost the race or false-fired), 120s anti-thrash backoff, `dev.log.prev` forensics, hot routes pre-warmed after every restart. Measured: zero kernel kills since the caps landed; anon flat ~1.44–1.45GB under combined dashboard+widget load (was 1.95GB in 50s); kill-test recovery ~15s, `GET /` warm at 0.04s.

Docs/meta:
6. **Docs aligned with the default tech stack** — README (Wasl→Wasil typo, stack line corrected to in-memory-by-default/Redis-optional, full scripts list, project-structure map, sandbox dev-ops section), new `.env.example` matching the Zod env schema, `package.json` identity (`wasil-ai` v1.0.0, `bun.lock` root synced, `--frozen-lockfile` re-verified green), Dockerfile header typo.

## Round-8 review (previous session) — issues found & fixed
Backend (P1):
1. **`/api/knowledge/upload` route missing — file upload 405'd on every attempt** (regression: the route documented as fixed in an earlier round had vanished from the tree while `api.knowledge.uploadFile` + the "إضافة ملف" dialog still POST to it). Restored: multipart-only, 10 MB dual gate (content-length pre-gate + parsed size), extension allowlist (PDF/DOCX/TXT/MD/CSV/JSON), shared `kadd` rate-limit bucket, extraction BEFORE row creation (an unparseable file fails fast with an actionable Arabic message instead of leaving a FAILED row that reprocess can never fix).

Backend (P2):
2. **CSRF on bodyless cookie-authenticated POSTs** — the session cookie is `SameSite=None; Secure` (embedded-iframe requirement), so cross-site requests carry it; `parseBody`'s JSON-only gate covered body-taking routes but `conversations/[id]/{takeover,resolve,assign,resume-ai}`, `agents/[id]/{publish,pause,archive,…}`, `knowledge/[id]/reprocess`, `channels/[id]/disconnect`, `auth/logout`, `demo/seed` accepted plain cross-site POSTs. New `assertSameOrigin()` (Sec-Fetch-Site proof, else Origin≈host with gateway-aware x-forwarded-host) enforced inside `requireAuth`/`requireUser` — every cookie-authenticated route inherits it; public widget routes (cross-site by contract) untouched. Verified: evil Origin → 403, same-origin → passes.
3. **Widget capability token stored in plaintext** (`Conversation.sessionToken`) — defeated the round-7 hashing rationale (leaked db file yielded usable thread capabilities). Now `sessionTokenHash` (SHA-256) with an **echo-verify handshake**: the widget re-presents its stored (conversationId, sessionToken) pair at boot; a valid pair echoes the same capability (idempotent, multi-tab safe), anything else gets a FRESH thread — a capability is never re-issued without proof and the raw token never touches the DB again. (Migration: old widget threads lost resumability — visitors start fresh threads; staff inbox rows persist.)
4. **Fallback-create could 500 on the sessionToken unique constraint** (stale localStorage pair colliding) — the engine now treats hash-collision as "capability exists → resume that thread" (the token IS the capability); impossible-to-resolve collisions surface cleanly instead of opaque 500s.

Backend (P3):
5. **Quota check/metering TOCTOU** — N concurrent turns across conversations all passed the pre-generation SUM check and overshot the monthly cap by full generation windows (≤60 s each). `runChatTurn` now reserves 1 billable unit BEFORE generation (visible to every concurrent check), settles the row with actual token counts on success, and releases it on every failure path via the turn's `finally` (failed turns still never bill; a process crash leaves ≤1 conservative unit).
6. **Admin self-demote lockout** — server now rejects role changes targeting your own membership (403) alongside the UI guard.

Frontend (P2):
7. **RTL password toggle misaligned** (auth panel) — the LTR input's `pe-10` reserved space on the right while the RTL-inherited `end-0.5` eye button sat on the left, overlapping the typed password. Wrapper now carries `dir="ltr"` so both resolve against the same direction.

Frontend (P3):
8. **Playground scroll-jacking** — the log forced `scrollTop = scrollHeight` on every stream delta, yanking back users who scrolled up; ported the inbox's stick-only-when-near-bottom rule (send always re-sticks).
9. **Playground suggestion chips clipped** — textarea auto-resize ran on `onInput` only, which never fires for programmatic `setInput` from a chip; resize is now an effect keyed on the value (chips also focus the input).
10. **Inbox message log silent to screen readers** — added `role="log"` + `aria-live="polite"` + localized label (matching the playground).
11. **Audit log showed raw key `team.role_change`** — dict had `team.role`; renamed key to match the server action (ar+en).
12. **Danger-dialog typed confirmation survived ESC/overlay dismiss** — reopening showed the org name pre-typed with the destructive button armed; `onOpenChange` now resets on every close.
13. **Invite dialog accepted malformed emails** — input not in a `<form>`, so native validation never ran; send button now gates on a real email shape.
14. **Billing meters read 0/limit while loading or on error** — indistinguishable from "actually empty"; meters now show skeletons while loading and a retry line on error.
15. **Stock dialog/sheet sr-only "Close" was English-only** — new `CloseLabelContext` bridged from i18n; screen readers announce «إغلاق» in Arabic UI (en fallback preserved).
16. **No URL/history sync for dashboard views** — refresh or Back always dumped the user on Overview. Views now mirror to `?view=…&agent=…&conv=…` (pushState on navigate → Back/Forward walk the visit history; boot restore reopens deep links; popstate is push-free via `applyNavigation`; InboxView keyed on the deep-linked conversation so its consume logic reruns). Re-clicking the active nav item is a no-op that only closes the sidebar.
17. **Unsaved settings edits silently discarded on navigation** — WorkspaceTab reports dirty state; `navigate()` asks before leaving settings (logout/org-switch bypass: they clear the user first).

Deferred by design (documented, not bugs):
- Widget double-tab concurrent first-handshake can create two threads for one visitor — benign (both usable), and a `(agentId, visitorId, channel)` unique constraint would break partially-cleared-localStorage flows with 500s. Trade-off recorded in DECISIONS D8.

## Round-7 review (previous session) — issues found & fixed
Backend (P1):
1. **Session tokens stored in plaintext in the DB** — a leaked `db/custom.db` (backups, file reads) yielded live 30-day credentials for every user. Schema now stores only `tokenHash` (SHA-256 of the opaque token); raw tokens live solely in the cookie/bearer header. Lookup by hash in `createSession/destroySession/getCurrentUser`. (Migration: sessions invalidated once — users re-login.)

Backend (P2):
2. **Widget thread reading rested on a URL-logged capability pair** — `conversationId + visitorId` travelled as GET query params (proxies/logs capture URLs) and both are client-known: replaying them from anywhere read the visitor's whole thread. Now the session handshake issues a server-generated 256-bit `sessionToken` (Conversation column, unique, backfilled on resume of legacy threads); polling moved GET → POST with the token in the body; the chat-send route validates the token pair too (wrong token → fresh thread, never the victim's). `visitorId` switched to `crypto.getRandomValues` (Math.random is predictable), with a self-heal for oversized legacy ids (old `uid()+uid()` produced 68–70-char ids that failed `max(64)` — caught live in browser E2E).
3. **WhatsApp webhook tenant resolution scanned 25 rows per delivery and fell back to "newest connection"** — with >25 tenants older verify handshakes 403'd and payloads without `phone_number_id` were delivered to whichever org connected last (cross-tenant misrouting by construction). Promoted `phoneNumberId` (@unique) and `verifyToken` to real indexed columns on ChannelConnection (connect route writes both); webhook does direct indexed lookups; the newest-connection fallback is removed (unroutable payloads are skipped).
4. **Hot-path indexes missing** — analytics/stats filter `orgId + createdAt` on Conversation/Lead/AppointmentRequest with no supporting index (full scans as data grows): added `@@index([orgId, createdAt])` to all three; `@@index([channelType, status])` on ChannelConnection (cross-tenant webhook lookups); `@@index([expiresAt])` on Session (per-login sweep).
5. **Remaining public/unbounded endpoints** — widget `config` GET was the only public widget route without a rate limit (added 30/min/IP); webhook GET verify handshake (30/min/IP); `data/export` (heavy multi-table serialization, added 5/hour/org).
6. **`agents/[id]` PATCH JSON.parse'd stored blobs raw** — a corrupted row turned PATCH into a 500; now `parseJson(..., {})` fallback (parity with the rest of the codebase).
7. **Zod gaps** — leads GET `status`/`q` went unvalidated into the where-clause (enum-bounded + length-capped now); `orgId`/`inviteId`/`confirmName` got `max()` bounds.
8. **Leftover `GET /api` "Hello, world!" scaffold** — replaced with a proper `jsonOk` health probe; `next.config.ts` now sets `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS (no X-Frame-Options — the app is intentionally iframe-embeddable).

Frontend (P1):
9. **Auth dialog clipped on small viewports** — stock DialogContent has no max-height; the ~650px sign-up panel hid the demo-login button and mode toggle on phones/landscape with no scroll. Wrapped in `max-h-[75dvh] overflow-y-auto scroll-slim` (same treatment as the legal dialog).
10. **Arabic server copy leaked into the EN UI via SSE errors** — playground rendered `evt.message` verbatim (paused/quota/human-handling paths are Arabic-only); widget did the same. Added `sseErrorMessage()` in lib/api.ts (code→localized copy mirroring SSE_ERROR_CODES) and an `ERR_COPY` table in widget.js (per-LANG, falls back to the server message for unknown codes).

Frontend (P2):
11. **Inbox was broken across the whole md range (768–1023px)** — the list pane was `w-full` + `shrink-0` until lg, so (a) picking a conversation collapsed the chat pane to 0px and (b) nothing could ever set `pane="details"` (info button was `md:hidden`): contact/lead/appointment details were unreachable on tablets. Fixed: list `md:w-72 lg:w-80`, chat hides at md while details is open, details becomes a wide sub-view at md (`md:flex-1`) / a 3rd column at lg, info button `lg:hidden`. Verified at 900px E2E (list → chat → details → back).
12. **Channels showed the WhatsApp connect form AND the error banner together** — form is now gated off while `channelsQ.isError`.
13. **Agent-card DRAFT pseudo-CTA** — Rocket + "نشر الوكيل" looked like a button but only opened the card; now a muted passive hint (`agents.draftHint` new key).
14. **Invite deep-links invisible** — `/?invite=TOKEN` now auto-opens the auth dialog on landing.
15. **Meaningless error copy** — clipboard-failure toast said "نسخ الكود" (a label); analytics missing-dates toast said "من تاريخ / إلى تاريخ". Real sentences now (`an.customRequired` key added; clipboard copy localized inline).
16. **URL validation** — duplicated "has a dot" heuristic accepted `a.b` and only failed at the server; both wizard + source-manager now share `isValidHttpUrl()` (lib/utils) with https:// auto-prepend for protocol-less input.
17. **Chart tooltips hardcoded RTL** — overview + analytics `TOOLTIP_STYLE.direction: "rtl"` forced RTL tooltips in EN; now derived from `lang`.
18. **TrustStrip heading/aria hardcoded** — moved to dicts (`landing.trustTitle/trustAria`).

A11y:
19. Overview recent-list status dot had `aria-label` without a role (ignored by most SRs) → `role="img"` (parity with inbox).
20. Sidebar usage meter was a bare div → `role="progressbar"` + aria-value* semantics (mirrors the shared UsageMeter).
21. Touch targets bumped: agent card menu / source rows / member remove `size-8→size-9`, password toggle `size-7→size-9`, wizard pending-source remove `p-1.5→p-2.5`.
22. Widget: screen readers re-announced the growing bubble on every SSE delta (aria-live on the log) → `aria-busy` while streaming; poll-interval leak fixed (disconnect check moved to the TOP of `poll()` — it never ran while the panel was closed, the normal state, so swept widgets leaked a 4s interval for the page's lifetime).

Design system:
23. Billing plan cards `p-5/rounded-xl` → `p-6/rounded-2xl` (matches the marketing pricing card rhythm).
24. Dead code sweep: 28 unused `common.*` keys, `brandLatin`, `auth.invalid/emailTaken/welcome`, `biz.leads.details`, `bl.features`, `agents.backToAgents/smEmptyCta/smFileSelected/pubSummary/pubChannel`, `store.leadFocusId`, unreachable `APPT_TOAST.REQUESTED` — removed from both languages; new keys added (`agents.draftHint`, `an.customRequired`, `landing.trustTitle/trustAria`). Verified with a repo-wide used-key↔dict cross-check: **all used keys resolve in ar+en** (caught and fixed a `common.perMonth` drop in the process, verified visually in the browser).

## Round-6 review (previous session) — issues found & fixed
Backend (P1):
1. **Visitor messages on HUMAN/ESCALATED threads were silently discarded** — the engine's human-handling guard returned BEFORE persisting the inbound message (widget showed an error, WhatsApp webhook dropped the text; the human who took over never learned what the customer said). Now the visitor message is persisted FIRST, `lastMessageAt` bumps (inbound activity reorders the inbox even on error paths), and only then is the AI suspended with the HUMAN_HANDLING event.

Backend (P2):
2. **No per-conversation turn serialization** — two concurrent messages on one thread (visitor double-send, Meta retry + fresh message) interleaved history reads and double-replied/billed. Whole turn body now runs under an in-process per-conversation mutex (`acquireTurnLock`: publish-own-gate → await-previous-gate; first implementation deadlocked by awaiting its own gate — caught in E2E, fixed, abandonment-safe).
3. **In-flight turns ignored takeover/pause/resolve** — an AI reply generated during a staff takeover still landed with a fresh `lastMessageAt`, and an in-flight `[[ESCALATE]]` clobbered HUMAN_HANDLING back to ESCALATED. Fix: state re-read before persisting (unstreamed reply dropped + no usage billed; streamed reply persisted since the visitor already saw it), and the escalate transition is now a conditional `updateMany` (`handlingMode:"AI"`, status ≠ ESCALATED).
4. **Persisted AI content diverged from the scrubbed stream** — the stream scrubber dropped `[[...]]` pairs anywhere while `parseDirectives` only stripped line-anchored ones (mid-line directives + the `clean || full` fallback leaked raw machine tokens on reload). Replaced with a single `createDirectiveScrubber` state machine used for BOTH the live stream and the persisted row; directive tokens now swallow their whole line; directive-only replies persist nothing.
5. **Widget poll "priming" permanently swallowed replies** — the first poll marked the whole latest-50 window as seen without rendering, so staff replies that arrived while the panel was closed (or after storage eviction) were never displayed. Priming removed; streamed replies persist their `done` messageId in history so restores seed `seenIds`; poll re-checks `streaming` (in-flight response during an active stream is a duplicate).
6. **URL ingestion buffered the entire body before the 2 MB cap** — OOM DoS via a huge origin; now content-length pre-check + bounded streaming reader that aborts mid-read.
7. **Agent duplicate dropped `usageLimitMessages`** — the owner's per-agent monthly cap silently vanished on copy.
8. **PDPL export omitted entire PII categories** — Contact (names/phones/emails/visitorIds), memberships, invites, agent versions, knowledge chunk text and analytics events were missing; unbounded queries elsewhere; silent truncation. Now complete (bounded, declared caps + `truncated` counters computed from real totals).
9. **WhatsApp webhook rate-limit key collision** — all tenants' Meta deliveries share egress IPs, so the global IP bucket throttled the whole platform at 60 msg/min combined. Removed the pre-HMAC IP limiter (all traffic past the HMAC gate is signature-verified); per-connection 240/min limits bound each tenant individually.
10. **One malformed webhook message aborted the whole payload** — per-message pre-processing moved inside the per-message try/catch; messages lacking from/id are skipped explicitly.

Backend (P3):
11. Login user-enumeration timing side-channel closed (dummy scrypt verify when the email doesn't exist).
12. RESOLVED AI-handled conversations reopen to AI_HANDLING when the visitor writes again (previously the AI answered "under" a RESOLVED row and the status never left RESOLVED).
13. Simulate endpoint now requires CONNECTED/PENDING channel (409 otherwise, mirroring the webhook path).
14. Human replies to non-widget threads are persisted as deliveryStatus PENDING (outbound WhatsApp isn't wired — previously claimed SENT while undeliverable).
15. `messages30d` in agent stats filtered on conversation.createdAt (over/under-counted); now message.createdAt.
16. `[[APPT]]` date/time validated semantically (2025-13-45 no longer accepted).
17. Escalation reasons: prompt asks the model to tag `[[ESCALATE:REASON]]`; reasons map to localized labels (dead `ESCALATION_REASONS` enum now used; triage by reason is meaningful).
18. Lead anti-fabrication: `[[LEAD]]` is honored only when the captured name/phone actually appeared in visitor messages — an echoed/imitated directive can no longer fabricate CRM records.
19. Stale `conversation.contactId` created two contacts when `[[LEAD]]` + `[[APPT]]` fired in one turn (in-memory row now synced).
20. Knowledge re-ingest swaps the chunk index atomically (old chunks deleted only inside the final transaction — a failure no longer loses TEXT/FAQ sources that can't be re-extracted).
21. `withIdleTimeout` tears the provider stream down on watchdog/early-exit (`it.return()`), instead of orphaning the socket + generation.

Frontend (P1):
22. **Inbox composer never cleared after sending** — the "guarded flush" compared against the store's `conversationId`, which is only set by deep links and cleared on consume, so the condition was always false and the sent text stayed in the composer (inviting duplicate sends). The target id now travels with the mutation and is compared against the live selection ref. Verified in-browser: reply → composer empty.

Frontend (P2):
23. Sidebar "upgrade" CTA is now role-gated (ADMIN+) like the billing nav — SUPPORT_AGENT/VIEWER no longer route into views that 403 and silently render 0-used meters.
24. All pollers (inbox ×3, knowledge ×2) stop after repeated failures instead of hammering a dead endpoint every 3–4 s forever (focus/invalidation refetch resumes them).
25. Channels preview now honors the full zombie-launcher contract (data-gen stamp on the script tag, cleanup bumps generation + resets load-guard + delayed sweep) — a late-executing preview script can no longer resurrect the launcher on dashboard views. Verified: boot ✓, navigate away → swept ✓.

Frontend (P3):
26. AddLeadDialog Cancel button uses the same draft-reset path as Esc/overlay cancel (raw `onOpenChange(false)` used to resurrect the typed draft).
27. Lead sheet status Select rolls back optimistically on server rejection (the snapshot lead never re-synced, leaving the wrong status displayed).
28. Leads/Appointments filtered no-match shows a dedicated "no results" empty state (the onboarding "get started" state with add-CTA used to lie under active filters).
29. Agent-detail forms reseed only on agent-id change (publish/pause/duplicate refetches no longer wipe unsaved edits mid-typing).
30. Billing reuses the shared `["knowledge","all"]` cache entry (a bare `["knowledge"]` key issued a second full org-wide GET for a count).
31. Mobile nav defers section scrolling until the Sheet unlocks (the Radix scroll-lock swallowed the first tap).
32. `SSE_ERROR_CODES` union added to types.ts and StreamEvent.code typed with it (engine codes now a shared contract).
33. Landing plan copy says "رسالة/messages per month" — the enforced entitlement counts messages, not conversations (~5× overstatement).

Widget (public/widget.js):
34. Poll interval self-clears when the host sweeps the root (previously one zombie poller per boot leaked for the page's lifetime, hitting the API even after unmount).
35. Boot failures are distinct and actionable (404 → wrong data-agent, 403 → domain not allowlisted, 429 → server copy verbatim) instead of one "reload the page" lie.
36. System messages carry the content-derived direction (`dir`); Arabic server copy no longer renders LTR-based in the EN widget.
37. A stale-generation script resets `__wasilWidgetLoaded` on abort — previously the next legitimate script early-returned and the demo widget never booted again.
38. Storage-blocked contexts memoize the fallback visitorId (each call used to mint a new one: every send created a new thread, every poll 404ed).
39. SSE provider errors are not rendered twice (the poll skips the identical SYSTEM row once already shown live).

Verified (round 6): `bunx tsc --noEmit` 0 errors (project code) · `bun run lint` 0 errors · E2E curl: HUMAN_HANDLING persists visitor message + responds in 0.3s · AI turn streams + persists clean text (0 directive leaks) · legit lead capture passes anti-fabrication (فهد العتيبي / 0551234567 → NEW) · escalation → ESCALATED + reason label + SYSTEM message · resolve → visitor message reopens to AI_HANDLING (73 deltas) · export includes contacts/memberships/invites + truncation markers · Browser E2E: landing → demo login → dashboard → inbox reply (composer clears) → channels preview boot + zombie sweep → sign-out → landing demo widget boots → 390px no overflow → footer pushes down naturally on long page.

## Round-5 review (previous session) — issues found & fixed
Backend (P1):
1. **Knowledge file upload route was missing from the tree again** (regression of the round-4 fix — `api/knowledge/upload` had vanished, so the UI's Upload button 405ed against the `[id]` route). Restored: multipart 10 MB dual gate (header + actual bytes), extension allowlist (PDF/DOCX/TXT/MD/CSV/JSON — CSV/JSON added to the `KnowledgeType` union), shared `kadd` bucket, actionable Arabic parse errors, `createKnowledgeSource` pipeline. Verified E2E: TXT → READY (1 chunk), `.exe` → 415.

Backend (P2):
2. **Org-level knowledge sources (`agentId = null`) were invisible to every agent** — the engine always filtered chunks by the concrete agentId, so org-wide sources passed quota, ingested to READY, then never answered a question. `retrieve()` now matches `{ agentId } OR { agentId: null }`.
3. **Widget message route parsed bodies before rate-limiting** — the one fully-public chat endpoint buffered unauthenticated JSON first, and the 1 MB content-length gate was bypassable via chunked encoding. Reordered (agent lookup → CORS → rate limit → body) and `parseBody` now enforces the cap DURING streaming with a bounded reader when no content-length header exists. The 429 also carries CORS headers now (cross-site customers could never read it before).
4. **AI provider calls had no timeout** — a stalled provider stream hung the SSE response / webhook loop forever. `withTimeout` (60 s total) + `withIdleTimeout` (60 s per-chunk watchdog) now wrap provider calls; aborts surface as the existing `AI_PROVIDER` error event.
5. **Human takeover replies could never reach a widget visitor** — staff replies were persisted but no widget endpoint exposed them (visitor thread went silent from both sides). New visitor-scoped poll endpoint `GET /api/widget/[publicId]/messages` (conversation+visitor bound, NOTEs never returned, CORS + rate limit) and the widget polls every 4 s while open, priming the seen-set on the first pass. **Verified E2E cross-tab: staff reply delivered to the visitor's widget in <5 s.**

Backend (P3):
6. Inbox messages endpoint returned the *oldest* 300 of long threads — flipped to newest-300 (desc + reverse), same pattern as the engine history.
7. Analytics overview: custom range hard-capped at 366 days (the series bucketing is range-proportional); the usage meter numerator now covers the same monthly billing period as its denominator (was range-scoped 7d vs monthly limit — deceptively low bar).
8. Invite acceptance at registration re-checks the plan member cap (fail-soft: registration always succeeds, over-cap acceptance is skipped) — a stale invite could previously push membership past the plan limit.
9. `AnalyticsEvent.agentId` gained a real relation with `onDelete: SetNull` (agent hard-deletes previously left dangling ids — org-level and per-agent analytics disagreed).

Frontend (P2):
10. **Org switch stranded the current view on the previous org's resources** → permanent 404/retry screens (agent-detail, inbox selection). `switchOrg` now resets navigation to overview before invalidating queries.
11. **Overview was role-unaware** — VIEWERs got a permanent error card ("Recent conversations" 403s) and hero/checklist/quick-action CTAs routed non-managers into 403 views. All overview queries + CTAs now respect the same NAV min-role table (`VIEW_MIN_ROLE`), with cards hidden when nothing is permitted.
12. **Lead detail Sheet self-closed when a status change moved the lead out of the active filter** (dropping unsaved notes). The sheet now holds a snapshot lead; the status Select mirrors changes locally (`status` state) so it doesn't visually revert. Verified in-browser: change status under an active filter → sheet stays open, shows the new status.
13. **EN-mode restore was defeated on mount** — the provider's mount effect flipped saved-EN visitors back to Arabic/RTL for a paint (undoing the pre-paint script), and SSR always rendered Arabic. Durable fix: the saved language now lives in the `wasil_lang` cookie — layout + page read it server-side (correct lang/dir/strings on first paint, no flash), the provider initializes from it, `setLang` writes it, and legacy localStorage preferences migrate once. Verified: `wasil_lang=en` → SSR `lang=en dir=ltr` + English content.
14. `streamChat` now mirrors `request()`'s 401 handling (drop bearer + global sign-out reset) instead of leaving the app "signed in" with a dead session during playground streams.
15. Inbox composer flush is guarded by "still selected" — a slow reply from conversation A can no longer erase a draft typed in conversation B.
16. Knowledge preview Sheet shows an error+retry state on fetch failure (previously claimed "no chunks yet").
17. Agent wizard invalidates the real org-wide cache key `["knowledge","all"]` (was `["knowledge","org"]`, a key nothing reads).

Widget (public/widget.js):
18. **Bot bubbles were white-on-white** (~1:1 — the chat looked empty): `.w-msg.bot` now carries `background: var(--w-color)`. Verified in-browser (teal).
19. **Locale detection was a tautology** (`"ar" : "ar"`) — every English string was dead code and EN host sites were forced RTL. Proper navigator detection; bubble direction now uses the app's Arabic≥Latin counting rule (the old dead-branch heuristic is gone).
20. A11y pass: panel `role="dialog"` + `aria-modal` + dynamic label, messages `role="log" aria-live="polite"`, typing indicator `role="status"` with a real label, minimal Tab focus trap (fullscreen mobile panel no longer swallows keyboard users), brand credit is a real link (the CSS for `.w-brand a` previously targeted nothing).
21. iOS Safari auto-zoom: input font-size 16px on ≤480px (fullscreen panel previously zoomed ~1.6× on tap, clipping header/composer).
22. Error states: server messages (rate limit/quota) are surfaced verbatim instead of a generic "network" lie; boot failure disables the composer with a visible system message (no more silent dead-send).
23. Citation parity: `meta.sources` are collected and rendered as a sources line under the AI bubble (the landing hero mock advertises a citation chip; the real widget never showed one). Verified live: "Sources: …" under a grounded answer.
24. **Zombie-launcher race fixed for real** — a late-executing widget.js read the *current* `__wasilWidgetGen` at execution time and always passed the staleness check (found live: launcher survived onto the dashboard). The host now stamps its generation on the script tag (`data-gen`) and the script compares against that.

Marketing/design system:
25. Pricing cards showed the currency twice ("SAR 449 SAR / month") — `priceUnit` is now cadence-only ("/ month" / "/ شهريًا") since `fmtSAR` already embeds the currency.
26. Hero chat mock had sides/colors inverted vs both real surfaces (customer in brand color at the wrong side) — swapped to match the widget/inbox convention; typing indicator uses the unused `landing.chatTyping` key instead of announcing literal "…".
27. TrustStrip vertical rhythm aligned to the rest of the landing (`md:py-24`).
28. Deleted the dead Tailwind v3 `tailwind.config.ts` (never loaded under v4 CSS-first config; its `hsl(var(--…))` wrappers would produce garbage if ever reactivated).

## Round-4 review (previous session) — issues found & fixed
Backend (P1):
1. **WhatsApp webhook GET handshake only matched the newest org's verify token** — Meta verification broke for every tenant except the globally latest connection. Fixed: scan all live connections' verifyTokens (mirrors the POST tenant-resolution policy); handshake wrapped in try/catch.

Backend (P2):
2. **Knowledge file upload was completely broken (never shipped)** — `api.knowledge.uploadFile` posted to `/api/knowledge/upload`, which matched the `[id]` dynamic route (405). New route: multipart 10 MB dual gate, extension allowlist (PDF/DOCX/TXT/MD/CSV/JSON), shared `kadd` rate bucket, parse-failure → actionable Arabic messages, `createKnowledgeSource` conventions (quota/audit/ingest). Verified E2E: TXT → READY (1 chunk), `.exe` → 415.
3. **Empty-string FKs in leads → raw 500s** — `assignedUserId:""` / `conversationId:""` skipped the guard and hit P2003. Fixed with `min(1)` on both zod fields (clean 400).
4. **Demo seed bypassed entitlements** — "تحميل بيانات تجريبية" created 1 agent + 5 sources past plan caps. Now enforces both quotas with QUOTA 429s.
5. **`knowledge/[id]/reprocess` had no rate limit** — same expensive outbound-fetch+re-ingest class as siblings; added the shared `kadd` 20/min bucket.
6. **Agent `actions`/`widgetConfig` were unconstrained `z.record(z.unknown())`** — up to 1 MB of arbitrary JSON, with `appointmentServices` injected verbatim into the system prompt. Replaced with typed schemas (≤50 services × 120 chars, bounded widget fields); PATCH merge stays backward-compatible.
7. **Pending-invite race** — `@@unique([orgId, email])` added (schema pushed); P2002 on concurrent invite now falls back to the refresh path instead of failing.
8. `appointments`/`leads` GET status params now zod-bounded; widget OPTIONS preflights degrade to 204 on DB errors instead of opaque 500s.
9. `UsageRecord` gained `@@index([orgId, agentId, createdAt])` — the per-agent quota aggregate runs on every chat turn.

Frontend (P2):
10. **Inbox draft survived conversation switch** — an un-flushed reply for conversation A would be delivered to B. Fixed: composer text + note mode reset in `selectConversation` (browser-verified).
11. **Settings workspace form went stale after org switch** — Save would overwrite the NEW org's profile. Fixed: `WorkspaceTab key={activeOrg?.id}` remount (no setState-in-effect; passes the new react-hooks lint rule).
12. **Agent-detail ⋯ menu delete executed instantly** — now reuses the confirm AlertDialog (same as the danger zone); verified dialog opens + cancels.

Frontend (P3):
13. `errorMessage()` no longer leaks Arabic fallback into the EN UI for non-ApiError rejections; `NETWORK` code localized both ways; `streamChat` no longer hardcodes EN "Network error" (playground falls back to dict copy).
14. `fmtRelative`: "قبل ٢ أيام" → "قبل يومين" (Arabic dual form).
15. Appointments REJECTED/CANCELLED (terminal) now confirm first (dialog verified, appointment untouched on cancel).
16. Analytics custom range rejects from > to with a readable toast (new `an.customRangeInvalid` key).
17. Inbox/leads debounced search keeps previous rows (`keepPreviousData`) — no full-skeleton flash per keystroke.
18. Knowledge view shares the `["knowledge","all"]` cache with SourceManager — one fetch instead of two.
19. widget.js: self-removing Escape listener (no leak per re-boot), typing indicator re-appended under the latest bubble, IME `isComposing` guard on Enter (widget send + AI reply verified E2E in-browser).
20. Auth panel name placeholder localized (`auth.namePh` AR/EN).

## Round-3 review (previous session) — issues found & fixed
Backend (P1):
1. **Invite deep-links never joined the org** — client register sent `invite`, server schema expects `inviteToken`; zod silently stripped it. Fixed both sides; invites are also now **email-bound** (a forwarded token can't grant membership).
2. **PDPL data export downloaded `"undefined"`** — server returned the payload bare, client reads `res.json`. Fixed: server wraps `{ json: JSON.stringify(payload) }`.
3. **Widget could never work on customer sites** — relative fetch URLs hit the customer's origin, and no CORS headers anywhere. Fixed: API base derived from `script.src` origin in widget.js + `widgetCorsHeaders()`/OPTIONS preflight on all three `/api/widget/[publicId]/*` routes (same origin-allowlist policy).
4. **Unbounded body buffering (memory DoS)** — 1 MB `content-length` gate in `parseBody`, 1 MB in the WhatsApp webhook (before HMAC buffering), 10 MB on knowledge upload.

Backend (P2):
5. Duplicate-agent no longer bypasses the knowledge-source quota; copies count against the plan cap.
6. Re-inviting an email refreshes the PENDING invite (token/role) instead of stacking quota-eating duplicates; revokes are audited as `team.revoke` (own label).
7. `reprocess` maps fetch failures to the URL_ERRORS dictionary and returns a 200/FAILED DTO on ingest failure (no more raw 500s); chunk-overlap is stripped when rebuilding text so reprocessing no longer grows content.
8. i18n: `assertMessageQuota`/org-not-found/500 fallback now Arabic (consistent with the in-stream quota message).
9. `sseStream` guards every enqueue — client disconnects no longer crash the stream; the turn still drains to completion so replies + billable usage persist.
10. AI stays suspended on `ESCALATED` conversations (previously kept answering after "تم تحويل المحادثة لموظف").
11. Message table gained `@@index([orgId, createdAt])` (analytics counts/series were full scans).
12. Rate limits: playground 30/min·user, inbound simulator 10/min·user, human replies 60/min·user, knowledge add 20/min·user (text/FAQ/URL).
13. Webhook HMAC now `timingSafeEqual`; playground conversationId is bound to the agent (no cross-agent history/usage mixing); org workspace cap counts OWNED orgs (invites no longer consume it); demo-seed race guard uses a deterministic publicId (P2002 actually arbitrates); expired sessions swept on login; conversations GET validates its filter params.

Frontend (P1):
14. **"Delete all data" could never succeed** — client sent no body and the UI gated on ADMIN while the server demands OWNER. Fixed: typed confirmation is transmitted, gate + hint are OWNER-aware.
15. **Leads search box did nothing** — server now filters name/phone/email/interest by `q`.
16. **Analytics usage meter showed "X / 0" + full red bar** — server fills `limitMessages` from entitlements (verified "85 / 5,000").
17. **Knowledge agent filter was dead UI** — the dropdown now drives both the cache key and the query (verified 8 → 1 rows).
18. **Widget preview worked once per session** — channels preview now resets `__wasilWidgetLoaded` + bumps `__wasilWidgetGen` (module-scope boot/sweep helpers run from an effect; sweep on unmount), verified across two previews.
19. Widget honors the agent's saved **position** (`--w-end/--w-start` CSS vars) and brand color on send-button/typing-dots/focus; close button has aria-label; Escape closes; focus returns to launcher; history capped at 50 entries.
20. Billing rendered "SAR 149 / /month" in English — EN `bl.perMonth` fixed to "month".

Frontend (P2):
21. Inbox: appointments card got an error+retry row (no longer lies "no requests"); chat header got an error branch (no endless skeleton); WAITING dot is amber (was gray = looked RESOLVED).
22. Audit log: added missing labels (`knowledge.add`, `knowledge.reprocess`, `conversation.resume_ai`, `billing.plan_change`, `appointment.create`, `team.revoke`) — no more raw machine keys.
23. Settings "Interface language" now actually switches the UI (setLang) in addition to persisting the org default.
24. `errorMessage()` localizes Arabic server errors for EN users via a code→EN map (auth failures, permissions, quota, rate limits…).
25. Add-lead dialog no longer resurrects the abandoned draft on cancel; agent pause/resume only disables the card in flight (not every card).

Design system:
26. Token contrast (WCAG AA verified both modes): light `--warning`/`--success` → 0.52L (tints now pass), light `--primary`/`--ring`/`--sidebar-*` → 0.49L/0.7α (sidebar nav + chips pass), dark `--destructive` → 0.68L (error banners pass), `--ring` alphas up to 3:1.
27. `--color-destructive-foreground` registered in `@theme inline` (was a no-op class — destructive toasts had 3.1:1 text).
28. Legacy toast component: RTL-aware exit animation (`slide-out-to-start-full`), raw `red-*` classes replaced with token-based ones.
29. Consistency: filter chips unified (`px-3 py-1.5` + focus-visible rings everywhere), row/list buttons got branded focus-visible rings, agent-detail title/typography tiers normalized, `p-3.5` off-rhythms → `p-4`, header card `p-4 sm:p-6`, icon chips `size-8 rounded-lg`, channels empty state uses the shared `EmptyState`, CONNECTED badge `/15` → `/10` tint, topbar `bg-card` (no-op backdrop-blur removed), dark-mode solid destructive buttons get `dark:bg-destructive/60`.

## Round-2 review (previous session) — issues found & fixed
Backend (P0/P1):
1. **WhatsApp webhook never executed turns (P0)** — `await runChatTurn(...)` on an async *generator* resolves immediately; the body never ran (no reply, no usage). Fixed: drain with `for await`, isolate per-message errors, tolerate `P2002` from concurrent Meta retries.
2. **Webhook bypassed the monthly quota (P1)** — every other entry point pre-checks `assertMessageQuota`; the webhook didn't. Fixed: engine-level guard `chatQuotaViolation()` inside `runChatTurn` (org plan cap **and** the previously-dead per-agent `usageLimitMessages` cap) before any billable work — no future caller can forget it.
3. **SSRF via redirects (P1)** — `fetchPublicPage` followed redirects after validating only the first host. Fixed: `redirect:"manual"` with per-hop re-validation + DNS resolution check (`lookup`) against private/CGNAT/link-local/IPv4-mapped ranges.
4. **Cross-tenant webhook misrouting (P1)** — unmatched `phone_number_id` fell back to "most recent org". Fixed: present-but-unmatched → skip; fallback only when the payload omits `phone_number_id`.
5. **Webhook idempotency race (P2)** — `providerMessageId` is now `@unique` (db pushed); insert-conflict arbitrates Meta retries.

Backend (P2):
6. Origin allowlist was only enforced on widget *config* — now shared `assertAllowedOrigin()` covers session + message too (non-browser clients without Origin/Referer still allowed).
7. Widget message could bind to any same-org conversation — lookup now requires `agentId` + `channel:"WIDGET"` (WhatsApp threads unreachable).
8. `appointments30d` used billing-period start instead of the 30-day window — aligned with sibling metrics.
9. `POST /api/team/invite` was the only sensitive endpoint without a rate limit — added 10/hour/org.

Frontend (P1):
10. Inbox inline lead form cleared all fields on submit *before* the mutation resolved — on error the user's typed lead vanished. Fixed: `mutateAsync` + reset/close only on success.
11. Analytics view rendered "all zeros / no agents" on query failure — added top-level error+retry guard around all sections.
12. Destructive dialogs (settings remove-member, channels disconnect) allowed double-submit — `disabled` + spinner guards.

Frontend/design-system (P2):
13. Light-mode `--warning` (0.68L) failed WCAG AA (~2.9:1) as small text; dark-mode `text-warning-foreground` on tints was near-invisible. Fixed: `--warning` → 0.55L (same as destructive/success), `--warning-foreground` → light (solid-badge pairing), and tint-background usages switched to the semantically-correct `text-warning`. Verified both modes.
14. Filter chips had two different selected styles + missing group semantics — unified to `border-primary bg-primary/10 text-primary` with `role="group"`/`aria-label` (leads, appointments, agents).
15. Row-actions icon drifted between `MoreHorizontal`/`Ellipsis` — unified to `Ellipsis`.
16. Playground sent on Enter during IME composition — added `isComposing` guard (matches inbox).
17. Channels simulator shipped `"+9665xxxxxxx"` as a real value — now a placeholder + regex-validated send.
18. Inbox list status conveyed by bare color dot — now `role="img"` + `aria-label` (status text).
19. Billing current-plan card had no error state — added error+retry row.
20. Source-manager reused "no sources" copy for empty *search results* — added `smNoMatch` (ar+en).
21. Wizard "Finish" silently discarded everything after a creation failure — Finish disabled while `createError` is set.

## Round-1 review (previous session) — issues found & fixed
1. **Login broken in embedded/iframe contexts (root cause)** — the preview panel embeds the app cross-site; browsers drop `SameSite=Lax` cookies there, so login succeeded server-side but the session never stuck (log showed repeated demo-login → /me → no dashboard calls). Fix: **dual-mode sessions** — server accepts `Authorization: Bearer <token>` (issued at login/register/demo-login, kept in localStorage) in addition to the httpOnly cookie (`src/lib/server/auth.ts#getSessionToken`); all 55+ API routes inherit it via `requireAuth/requireUser`. Cookie upgraded to `SameSite=None; Secure`. Verified: `/me` + authed APIs work with bearer only, sessions survive cookie wipe + reload.
2. **New signups could never create their first org** — `POST /api/org` used `requireAuth`, which 403s exactly when the user has no membership yet. Fixed to `requireUser`; UI path register → CreateOrgPanel → dashboard verified E2E.
3. **Widget zombie/race** — async `widget.js` could execute after landing unmount (launcher leaked onto dashboard), and `__wasilWidgetLoaded` blocked re-init on SPA return to landing. Fixed with disposed-guarded sweep + flag reset in `PublicDemoWidget`.
4. **`clientIp` spoofing** — took the first (client-controlled) XFF entry; now prefers gateway-set `X-Real-IP`, else last XFF hop. Rate limits can no longer be bypassed/attribute-polluted.
5. **demo-login rate-limit response** was `{error}` (didn't match the `{code,message}` error contract) → now proper `HttpError` shape; demo limit raised 6→12/10min.
6. **Dead/confused code**: `getEntitlements` period-start expression, redundant handling-mode ternary in conversation reply, sign-in password field had `minLength=8` (could block legacy passwords) → all fixed.
7. Logout now also clears bearer token + stored org id and resets nav state.

## What exists now
A complete, working Arabic-first AI-agent SaaS platform (Wasil AI / واصل AI) at repo root:

- **Marketing landing** (`src/components/marketing/`) — Arabic/English, RTL, animated hero chat, pricing in SAR, legal drafts.
- **Auth & tenancy** — register/login/demo-login/logout, multi-org membership, roles (OWNER/ADMIN/AGENT_MANAGER/SUPPORT_AGENT/VIEWER), invites.
- **Dashboard** (`src/components/app/`) — overview + onboarding checklist, agents (wizard/detail 7 tabs/playground), knowledge manager, shared inbox with handoff, leads, appointments, analytics, channels (widget + WhatsApp sandbox), billing (SAR plans + usage ledger), settings (team/data/audit).
- **Backend** (`src/app/api/**`, ~55 routes) — tenant-scoped, zod-validated, audited, rate-limited; SSE streaming chat engine shared by playground/widget/WhatsApp; entitlements + usage metering.
- **Widget** (`public/widget.js`) — embeddable vanilla-JS chat widget; live demo wired on the landing page via the `public-demo` agent.
- **Database** (`prisma/schema.prisma`, 16 models) — pushed to `db/custom.db`.
- **Docs** — TASKS.md, DECISIONS.md, this file.

## Verification results (actual commands)
| Check | Command | Result |
|---|---|---|
| Types | `bunx tsc --noEmit` | 0 errors (project code; vendored `examples/`, `skills/` untouched) |
| Lint | `bun run lint` | 0 errors, 1 benign warning (font link in App Router layout) |
| Server | `bun run dev` (port 3000) | Running, `dev.log` clean of errors |
| API E2E | curl suite | auth/me/agents/conversations/leads/appointments/analytics/usage/billing/channels/audit — all pass, tenant-scoped |
| Streaming | curl SSE | Arabic deltas char-perfect; citations attached; directives scrubbed |
| AI grounding | widget/playground turns | Prices match knowledge verbatim (450/120/890 SAR); EN→EN; lead captured from chat |
| Browser E2E | agent-browser | landing → demo login → onboarding 6/6 → inbox takeover + human reply → agent playground → analytics → channels → mobile 390px (no overflow) → sign-out |

## Try it
1. Preview panel (right side) → landing page. Chat with "سالم" via the floating widget (real AI).
2. "تسجيل الدخول" → "دخول تجريبي" → full dashboard seeded with 30 days of realistic data.
3. Golden path: الوكلاء → open "سالم" → التجربة (playground) → المعرفة (add source) → القنوات (embed snippet) → صندوق المحادثات (takeover the escalated conversation).

## Blockers (external — cannot be resolved in this environment)
1. **TurboStarter Core Kit** license/repo (mandated foundation) — equivalent architecture implemented; see DECISIONS D1.
2. **Meta WhatsApp production** — app review, WABA, phone number ID, permanent token. Webhook + sandbox pipeline ready.
3. **Saudi PSP** (Moyasar/PayTabs/Tap) credentials for Mada/Apple Pay — sandbox checkout only.
4. **ZATCA e-invoicing** legal review — draft notices shown.
5. **Native mobile builds** — no Xcode/Android toolchain or store accounts; responsive web app covers the companion scope.

## Next executable tasks (priority order)
1. Swap `src/lib/server/rag.ts#retrieve` to pgvector + multilingual embeddings (interface unchanged).
2. Move knowledge ingestion to a background queue (BullMQ) — engine already separates extract/chunk/embed.
3. Wire PSP checkout + webhook-driven plan state; enable `isSandboxBilling()=false` gate.
4. WhatsApp embedded signup + template messaging once Meta approval lands.
5. Add conversation-transcript analytics events for P1 knowledge-gap suggestions.

## Resume commands
```bash
bun run dev            # app on :3000 (already running)
bun run db:push        # sync schema
bun run lint           # eslint
bunx tsc --noEmit      # typecheck
curl -X POST localhost:3000/api/auth/demo-login   # seed + session (demo@wasil.ai / demo1234)
```
