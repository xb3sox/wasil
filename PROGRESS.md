# Wasil AI — واصل AI — PROGRESS.md

## Current phase
**Phase 15 (round-5 review: code + UX + design system) — complete, browser-verified.**

## Round-5 review (latest session) — issues found & fixed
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
