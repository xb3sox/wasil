# Audit R3 — Coverage Matrix (ISSUE-064, 2026-11-11)

Third production-readiness audit round (after ISSUE-062/R1, ISSUE-063/R2).
Five parallel read-only auditors (A: security & AI-risk, B: database & financial
integrity, C: frontend design & RTL, D: functionality & journeys,
E: performance & QA) cross-challenged the post-R2 codebase — with priority on
the NEWEST fixes (highest regression risk) and the AI surfaces. 22 findings
+ 7 test-quality items (2 added by GATE-R3); every one dispositioned here. Legend: **fixed** =
landed + verified this round · **tested** = verified sound, no action ·
**blocked** = owned by an open backlog issue.

## Dispositioned findings (22 + TQ)

| ID | Sev | Finding (short) | Disposition | Evidence |
|---|---|---|---|---|
| R3-PF-1 | HIGH | RAG vector cache keyed org-only → agent B missed its own chunks for one 60s TTL window whenever agent A warmed the cache first (every multi-agent org) | **fixed** — cache key `${orgId}:${agentId ?? "*"}` + `invalidateRagCache` sweeps org-prefix keys + integration pin `tests/integration/rag-cache.test.ts` (TQ-4) | rag.ts:203-208,129-134 |
| R3-FE-1 | HIGH | Switch thumb escaped the track in RTL (physical `translate-x`, no mirror) on all live consumers (inbox note-mode, agent-detail ×3, settings webhook) | **fixed** — `rtl:data-[state=checked]:-translate-x-[calc(100%-2px)]`; browser-verified AR: checked thumb [563→579] inside track [562→594], overflow=false both states | switch.tsx:24 |
| R3-DB-1 | MED | Stripe webhook no event-level idempotency: stale `checkout.session.completed` replay could downgrade a paying org; `subscription.updated/deleted` never checked sub-id → S1's late-retried `deleted` could drop an org on S2 to TRIAL | **fixed** — checkout skips events older than `planActivatedAt` (event.created vs activation); updated/deleted skip events whose sub-id ≠ `org.stripeSubscriptionId` | billing/webhook/route.ts:93-99,121-125,146-148 |
| R3-FE-2 | MED | Marketing mobile hamburger missed the touch-target sweep (36px vs sibling 44px) | **fixed** — `size-11 sm:size-9 md:hidden`; browser-verified 390×844: 44×44 | site-header.tsx:129-138 |
| R3-SEC-1 | LOW | `guardedPublicFetch` re-sent caller headers (webhook HMAC `x-wasil-signature`, custom-action Authorization) to every redirect hop — cross-origin hops leaked same-org secrets | **fixed** — cross-origin hops re-send only `content-type` (when a body exists); same-origin hops unchanged | ingest.ts:312-323 |
| R3-SEC-2 | LOW | `/api/cron/retention` unauthenticated when prod ran with `DEMO_MODE=true` — the one demo surface not prod-blocked | **fixed** — gate is `IS_PROD` alone (DEMO_MODE no longer exempts) | cron/retention/route.ts:20-21 |
| R3-SEC-3 | LOW | Custom-action results entered the LLM context at ASSISTANT role → external endpoint output carried assistant-weight trust (steering) | **fixed** — rides as a USER-role data message (injection-weight demotion); text already framed as data | chat-engine.ts:537-545 |
| R3-SEC-4 | LOW | `requireApiKey` skipped the org-suspension gate `requireAuth` enforces (future key routes would bypass suspension) | **fixed** — suspension check inside requireApiKey (org include), guard-parity copy | integrations.ts:44-57 |
| R3-DB-2 | LOW | transfer-ownership TOCTOU: role check outside tx → two concurrent transfers minted two OWNERs | **fixed** — conditional demotion (`role:"OWNER"` predicate) INSIDE the tx, count≠1 → 409 before target touched | transfer-ownership/route.ts:55-68 |
| R3-DB-3 | LOW | `resolveWhatsAppConversation` find-then-create unarbitrated → concurrent first deliveries split one contact's history across two threads | **fixed** — keyed in-process lock per (org,channel,contact) around resolve (D18 single-process posture; turn mutex only covers existing threads) | chat-engine.ts:57-101 |
| R3-DB-4 | LOW | WA simulator contact create lacked the P2002 fallback its webhook twin has → double-submit 500 | **fixed** — mirrors webhook's P2002→refetch | whatsapp/simulate/route.ts:58-75 |
| R3-FE-3 | LOW | Public help page disclosure marker `›` didn't mirror in RTL (in-app help uses direction-neutral kit Accordion) | **fixed** — `flip-rtl` on the marker; browser-verified `matrix(-1,0,0,1)` in AR | help/page.tsx:59 |
| R3-FE-4 | LOW | Share-page fallback card drifted past the D20 share exception (rounded-3xl p-8) | **fixed** — rounded-2xl p-6; browser-verified 20px/24px | chat/[publicId]/page.tsx:60-62 |
| R3-FE-5 | LOW | Kit dialog/sheet close buttons used `focus:` rings (ring on pointer open) vs the product `focus-visible` recipe (058) | **fixed** — `outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50` both files | dialog.tsx:76, sheet.tsx:77 |
| R3-FN-1 | LOW | Share-page chat dropped SSE error-frame codes → paused/quota/rate-limit all showed one generic line (widget + playground were code-keyed) | **fixed** — `SSE_ERROR_COPY` map mirroring widget ERR_COPY, keyed on frame code + page lang | chat-client.tsx:33-83,508-509,554-558,569,625 |
| R3-FN-2 | LOW | Inbox takeover lost-race 409 toasted but didn't refetch (stale button up to one poll interval); EN CONFLICT copy lost the refresh hint | **fixed** — onError invalidates conversation/messages/list; EN CONFLICT → "…refresh and try again" | inbox-view.tsx:208-216, api.ts:439 |
| R3-FN-3 | LOW | Appointment confirm under concurrent writes → P2034 surfaced as generic 500 (double-booking itself was prevented) | **fixed** — P2034 caught → localized 409 CONFLICT | appointments/[id]/route.ts:76-84 |
| R3-FN-4 | LOW | Knowledge add toasted SUCCESS even when the route returned `status:"FAILED"` (extraction failure) | **fixed** — FAILED → error toast with server error (text/faq/url muts) | source-manager.tsx:125-155,162-166 |
| R3-FN-5 | LOW | Sessions list/revoke UI absent (Session model only managed implicitly) | **blocked** — already owned by open ISSUE-046 (sessions UI); no new decision needed | issues/open/046 |
| R3-PF-2 | LOW-MED | Conversations list ORDER BY lastMessageAt had no serving index → temp B-tree per page | **fixed** — `@@index([orgId, lastMessageAt])` + db:push | schema.prisma:299 |
| R3-PF-3 | LOW | Vitest teardown left orphaned test-vitest.db-wal/-shm sidecars (4MB, violated the file's own contract) | **fixed** — sidecar rmSync in setup+teardown; verified clean post-run | tests/setup/global-setup.ts |
| R3-PF-4 | LOW | busy_timeout best-effort (first-executor connection only); no synchronous=NORMAL under WAL | **fixed** — `PRAGMA synchronous=NORMAL` (WAL-safe) + `connection_limit=1` in DATABASE_URL (one pooled connection → deterministic pragma) | db.ts:20-25, .env (untracked) |
| TQ-1..3 | QA | Weak assertions: brute-force pin broke on first 429; enumeration equalizer compared message only; revoked-key test didn't pin lastUsedAt | **fixed** — 10 non-429 + 11th 429 + cross-IP 429; full-envelope equality; lastUsedAt null pin | auth-flows, api-key-auth |
| TQ-4 | QA | RAG per-agent cache unpinned | **fixed** — tests/integration/rag-cache.test.ts (fails on the org-key bug, passes with fix) | suite |
| TQ-5 | QA | Retention cutoff `lt` boundary unpinned | **fixed** — boundary rows (cutoff−2s purged / cutoff+60s survives), deterministic margins | retention.test.ts:80-94,122-124 |
| TQ-6 (GATE) | QA | SEC-1 redirect-hop header policy unpinned | **fixed** — 2 pins in ssrf.test.ts (stubbed fetch, IP-literal hosts): cross-origin hop strips signature/auth keeps content-type; same-origin hop keeps headers | ssrf.test.ts:27-84 |
| TQ-7 (GATE) | QA | SEC-4 requireApiKey suspension gate unpinned | **fixed** — suspended org + valid key → 403 FORBIDDEN | api-key-auth.test.ts:74-80 |

## Inventory coverage (nothing silently skipped)

- **Routes/pages (9)**: re-verified via browser + C's cohesion matrix — /, /login, /help (marker fix), /legal/*, /chat/[publicId] (card fix), error/not-found/loading. Status: **tested**.
- **App views (12) + agent sub-views**: C cohesion matrix re-run post-R2 (touch targets, lazy loaders, selectors, chip/focus/error/toast/skeleton grammars) — R2 fixes confirmed landed, 2 new findings (FE-1/FE-2) fixed. Status: **tested + fixed**.
- **API routes (86 files / 99 handlers)**: A mapped all 84 cookie-auth routes → guard/role/org-scope/CSRF (13 write-heavy spot-challenged in depth); D traced the 8 hottest contract surfaces; E re-ran EXPLAIN on hot paths. Status: **tested**; 7 route files fixed.
- **DB models (22)**: B PRAGMA-verified R2 indexes live in the actual DB file, P2002 fallback paths org-safe, retention cascade order, WAL+foreign_keys+quick_check; zero orphans/negatives/unsettled reservations. Status: **tested**; 1 model fixed (Conversation index).
- **Server libs (26)**: A/B/D/E re-attacked the security/data/chat-critical set (guardedPublicFetch probed empirically: hex/decimal/compressed IPv6, 0.0.0.0, zone-id, trailing-dot DNS, redirect hops, credential-URLs — all fail closed). Status: **tested**; 5 libs fixed (rag, ingest, chat-engine, integrations, db).
- **Financial precision**: quota reserve→settle→release re-verified (no leaks/negatives, crash ≤1 unit ages out); ISSUE-038 period math re-proven (7/7 Riyadh boundary vectors); no float money anywhere; plan limits enforced at every entry. **tested**; Stripe replay idempotency fixed (DB-1).
- **AI surfaces (mandate §5)**: prompt-injection containment re-verified (RAG neutralization, org-scoped retrieve, directive scrubber fail-safe, LEAD anti-fabrication, ESCALATE whitelist, APPT→REQUESTED-only); action results demoted to data-role (SEC-3); share/widget serialization audited (only public agent fields; sessionToken-hash capability; NOTE rows excluded). Residual: LLM-level injection resistance inherently unprovable statically (documented since R2). Status: **tested + fixed**.
- **Kit (60 components)**: C physical-class sweep — live kit logical (dormant sidebar/pagination/breadcrumb physical classes = D21.1 retain); switch.tsx fixed (FE-1); dialog/sheet close fixed (FE-5). Status: **tested + fixed**.
- **Roles (5 org + platform)**: A authz matrix re-mapped (all 84 routes); role gates match canonical matrix; requireApiKey parity fixed (SEC-4). Status: **tested**.
- **Journeys (10)**: D traced post-fix (publish idempotency, visitor chat incl. partial-failure persistence, takeover arbitration, appointment tx, knowledge lifecycle, team+2FA, billing, contracts, i18n, view states) — all TRACED-OK; 4 low fixes (FN-1..4). Status: **tested + fixed**.
- **i18n (15 dicts)**: parity suite green (45/45); R3 copy added with AR+EN in sync (transfer 409, appointment 409, CONFLICT EN hint, share-page SSE map). Status: **tested + fixed**.
- **Themes/devices**: browser-verified AR/RTL (login→dashboard→agent-detail→tabs→inbox→help→share) + EN toggle + mobile 390×844 + landing; dark unchanged (token-only styling, R2 audit posture — no theme logic touched this round).
- **Frozen contracts**: health keys, SSE frames (meta|delta|action|error|done + [DONE]), API_ERROR_CODES, CSRF/orgId/webhook-HMAC/quota invariants, directive tokens — untouched; suite re-verified.
- **Test infra**: 240 → **241 tests** (new rag-cache pin; 4 suites strengthened); sidecars cleaned; load-validate.sh NOT run (E verified it is state-mutating — honest skip, single-instance EXPLAIN evidence used instead).

## In-fix incident (honest record)

The per-agent cache key (PF-1) initially broke `invalidateRagCache(orgId)` — it
deleted the OLD org-only key, silently disabling invalidation for per-agent
entries. Caught during fix review; fixed with an org-prefix sweep
(rag.ts:129-134). No test pinned invalidation before; the cache-key pin + code
review cover both now.

## Gate round (GATE-R3 — independent verifier, PASS)

| ID | Finding | Disposition |
|---|---|---|
| — | All 22 fixes + 5 TQ items re-inspected hunk-by-hunk; battery re-run; browser 4-way switch geometry (RTL/LTR × checked/unchecked) re-measured; frozen contracts confirmed untouched; no test weakened; no scope creep | **PASS** |
| — | "23 findings" was an off-by-one (actual 22) in matrix/issue/changelog prose | **fixed** — counts corrected; every row traced to a diff hunk, none skipped |
| — | SEC-1 + SEC-4 lacked automated pins | **fixed** — TQ-6/TQ-7 added (241 → 244 tests) |
| — | Checkout replay guard clock-skew residual (server ahead of Stripe false-blocks an upgrade inside the skew window) | **accepted** — inherent to the Stripe-recommended staleness pattern; documented on the guard |
| — | Cosmetic: appointments tx body indentation; stray blank line after DIRECTIVE_TOKEN_RE | **fixed** |

## DoD battery (final)

| Check | Result |
|---|---|
| `bun run test` | **244 passed / 244** (was 240) — 24 files |
| `bunx tsc --noEmit` | exit 0 |
| `bun run lint` | 0 errors (5 pre-existing warnings, untouched files) |
| Health | `{"ok":true,"service":"wasil-ai","checks":{"db":"up"}}` |
| Browser | AR/RTL login→dashboard→agent-detail (switch overflow=false) ✓ · help marker matrix(-1) ✓ · share card 20/24 ✓ · mobile 390×844 hamburger 44×44 ✓ · EN toggle ✓ · zero page errors ✓ |
