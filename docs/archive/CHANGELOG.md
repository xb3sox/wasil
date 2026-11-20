## [ISSUE-130] — 2026-11-20 — Docs naming + organization pass (CLOSED)

- **Naming (owner directive "lower case instead of caps"):** 18 live markdown
  docs renamed to `UPPERCASE_SNAKE_CASE` via `git mv` (10 docs root, 6
  runbooks, 2 observability). Already-CAPS files unchanged (CHANGELOG, TASKS,
  DECISIONS, READMEs); contracts excluded: `api/*.yaml` machine specs,
  `archive/**` frozen by law, `issues/**` tracker filename contract.
- **Organization:** `docs/README.md` created as the single docs map (every
  live doc + purpose + naming policy); root README docs table slimmed to
  entry-point pointers (no-duplication law D27); dead `docs/issues/`
  tombstone deleted (zero inbound refs; pointer duties absorbed).
- **Ref integrity:** 31 live files updated — AGENTS.md, README, tracker
  one-liners + prose (4th-col text only; parser reads 3 columns),
  scripts/{perf-budget.ts,backup.sh,restore.sh}, perf-budgets.json, ci.yml,
  next.config.ts, src comments (proxy/csp/auth + 3 marketing sections),
  DECISIONS ADR bodies, renamed docs' cross-refs, open issues 036/107/127/
  128, mission/state.json AG-1 active ref. Historical records untouched:
  closed issues, dated changelog entries, state.json EV-*/history/RSK-6.
- **Verification:** plan agent-reviewed pre-execution (verdict MODIFY → 5
  changes adopted); scoped greps prove zero live old-path references;
  `bun run verify` exit 0 (512 passed / 2 todo); no build (D18b).

## [ISSUE-129] — 2026-11-20 — Documentation architecture pass (CLOSED)

- **Phantom-bug errata (headline finding):** ISSUE-004's "corrupted push
  branch filter (`branches: ain]`)" never existed — byte-level archaeology
  (`git cat-file` + `od` on every ci.yml blob; `git log -S`) shows
  `branches: [main]` since file creation. The false diagnosis came from the
  terminal display layer consuming `[m` as an ANSI reset, rendering
  `[main]` as `ain]` — it fooled ISSUE-004's author and two 2026-11-20
  review agents before byte-proof caught it. Errata recorded in the root
  CHANGELOG + issue-004; **byte-truth rule** added to AGENTS.md.
- **Truth-sync:** ADR range D1–D38 everywhere (AGENTS, constitution, README,
  readiness-checklist, traceability-matrix); DECISIONS index gains D36 +
  D37-tombstone + D38 rows + D3→D36 retrieval note; README gains the full
  18-script list, BM25/IDF stack wording, SSR-landing structure, and
  docs-table rows (constitution, DoD/security/a11y groups); proxy-rename
  wording fixed (embedding, constitution, traceability, .env.example);
  EMAIL_FROM documented; PR template de-numbered; perf drift note
  (1033.3 → 1083.7 KB measured by EV-21-1, ~6% headroom left); endpoint
  audit honest cutoff (86/100 triaged); a11y runner-scripts annotated dead.
- **Structure:** backup-restore runbook moved into `docs/runbooks/` (6th
  scenario) + all inbound refs (state.json, scripts, readiness, index);
  root `DECISIONS.md`/`TASKS.md` redirect stubs + duplicate root CODEOWNERS
  deleted (zero inbound links, `.github/` canonical); `docs/archive/README.md`
  created (frozen-history index).
- **Tracker slim:** `issues/README.md` master-index digests → one-liners
  (106 KB → 35 KB, −67%); full closed-issue digests remain in the issue
  files + this changelog; pre-slim blob retrievable at commit `41294c5`;
  `tracker:verify` PASS at every step (129 rows, next-free ISSUE-130).
- **Follow-ups filed:** ISSUE-127 (endpoint re-triage), ISSUE-128 (a11y
  runners in-repo).
- verify 512/2 todo (54 files) · tracker PASS · mission reconcile + stamp.

## [ISSUE-126] — 2026-11-20 — Durable job queue + transactional outbox (CLOSED)

- **Numbering note (R-2 M-2)**: the Stage-0 roadmap's "128" queue slot
  shipped as ISSUE-126 — tracker next-free IDs win over roadmap table
  numbers; recorded in the audit doc and the issue file.
- **D38 ADR** (`docs/decisions/DECISIONS.md`): at-least-once job semantics
  (attempts at claim, 5s×2ⁿ⁻¹ backoff cap 10min, maxAttempts → DEAD DLQ,
  PermanentJobError immediate dead-letter, 5-minute visibility timeout for
  crashed RUNNING rows) + outbox semantics (persist-first, stable row-id
  delivery identity for receiver-side dedupe, all-failed-only retry
  30s×2ⁿ⁻¹ cap 15min, deliveredAt = "removed from queue").
- **Schema**: `Job` (app-minted monotonic ids — FIFO airtight inside one
  millisecond, the multi-message WhatsApp payload-order law) + `OutboxEvent`
  (backoff-gated dispatcher scan), both org-cascaded with covering indexes;
  db:push applied to the live and test DBs.
- **Migrated surfaces**: WhatsApp AI turns (post-ack `after()` drains →
  `chat.turn` jobs — a crash after Meta's 200 can no longer lose the
  visitor's answer); takeover auto-summary (best-effort `after()` →
  in-transaction `conversation.summary` enqueue); `emitWebhooks`
  (fire-and-forget HTTP → persist-first outbox; all call sites unchanged).
- **Engine**: visitor message is find-or-create by `providerMessageId` —
  a crashed attempt's partial work is resumed, not duplicated (partial
  failure recovery pinned by test).
- **Worker**: in-process poller from `instrumentation.ts` (3s interval +
  debounced ~50ms enqueue poke, `JOBS_DISABLED=1` kill-switch, never-
  overlapping ticks); retention sweeper prunes DONE jobs 7d / DEAD 30d /
  delivered outbox 7d.
- **Verification**: 512 passed / 2 todo (+26), i18n 1743=1743, tracker PASS;
  live browser golden path — takeover → in-tx job → worker → real Arabic AI
  summary rendered in the details pane; widget grounded+cited reply intact;
  375 zero-overflow; zero console/page errors.

## [ISSUE-125] — 2026-11-20 — Knowledge-gap mining + R-1 review hygiene (CLOSED)

- **Per-message escalation key**: `MessageMeta.escalationReason` — the raw,
  language-independent `ESCALATION_REASONS` key stamped on the AI reply's meta
  at persist time (chat-engine resolves `reasonKey` right after
  `parseDirectives` and reuses it for the conversation transition). The
  conversation-level localized label was mining-hostile (language-dependent,
  overwritten by later escalations); analytics events were best-effort only.
- **Gap mining engine**: `src/lib/server/knowledge-gaps.ts` — bounded SQL
  fetch of gap candidate rows (ungrounded OR `INSUFFICIENT_INFO`, delivered
  only, non-PLAYGROUND, question-paired via correlated subquery on the
  `[conversationId, createdAt]` index, 1000-row scan cap, greeting-like rows
  dropped) + pure `groupGapRows` grouping over `normalizeGapKey` — the SAME
  Arabic-normalization law retrieval uses (D36): hamza seats, tashkeel,
  tatweel, ta-marbuta, case and punctuation fold so orthographic variants of
  one question merge into a single ranked item (most-recent variant +
  conversation displayed).
- **Surface**: analytics overview payload += `knowledgeGaps {items, capped}`
  (top 20 by count; escalated/ungrounded split; honest `capped` flag when the
  scan bound is hit). New "الفجوات المعرفية / Knowledge gaps" card in the
  analytics view — DataTable grammar of the staff table (sortable end-aligned
  numerics, dir=auto questions with truncation + title, Gregorian last-asked)
  with a row action that deep-links into the asking inbox thread
  (`navigate("inbox", {conversationId})`).
- **R-1 review F2 (folded)**: `groundedAnswers` denominator no longer counts
  FAILED partial AI replies — a mid-stream provider failure is a delivery
  failure, not an ungrounded "answer". Same filter in the gap scan.
- **R-1 review F1 (folded)**: `validateForPublish` now re-validates the blobs
  — `agentActionsSchema` + `agentWidgetConfigSchema` + the `allowedOrigins`
  bound (≤20 × ≤200, mirroring PATCH) — so a hand-corrupted snapshot (or any
  config round-tripping through stored JSON) can never bypass the PATCH zod
  bounds on publish or rollback.
- **R-1 review F3 (folded)**: label-delete TOCTOU in
  `PATCH /api/conversations/[id]` surfaces as a clean 400 (P2003 catch)
  instead of a 500 — defense-in-depth on the test-pinned foreign-label path.
- **R-1 review F4/F5 (folded)**: `expandQueryTokens` exported from `rag.ts`
  and imported by the retrieval eval harness (the golden set can no longer
  silently diverge from the production query pipeline — D36's core promise);
  duplicate "توصيل" expansion term removed.
- **Demo dataset**: 4 gap-bearing conversations (the gift-card question in 3
  orthographic variants → one merged row count 3 split 1 escalated + 2
  ungrounded; a commercial-registration escalation) with per-message meta
  overrides mirroring live rows; live demo org refreshed via the established
  cascade-delete → self-heal re-seed procedure.
- **Verification**: 486 passed / 2 todo (+21: 10 unit mining primitives, 9
  integration gap pins, 2 rollback blob-bounds pins), i18n 1743 = 1743
  (+10), tsc 0 errors, lint 0 errors; browser QA EN+AR light+dark 1440, AR
  mobile 375 scrollWidth=375 zero-overflow, deep-link golden path into the
  inbox thread, cited KPI coherence (11/15), zero page/console errors;
  VLM dark-card review triaged (alignment claim disproven by computed
  styles; remaining nits are app-wide DataTable conventions).

## [ISSUE-124] — 2026-11-20 — Agent version rollback + diff UI (CLOSED)

- **Version history APIs**: `GET /api/agents/[id]/versions` (index — summary
  rows only, desc) and `GET /api/agents/[id]/versions/[version]` (the parsed
  snapshot DTO; malformed → 400, missing → 404, corrupt snapshot → 500). The
  AgentVersion rows every publish already minted finally have a read surface.
- **Rollback**: `POST /api/agents/[id]/rollback {version}` — forward-only
  history (restoring version N mints snapshot N+1, so "undo the undo" is just
  another rollback and audit never lies about what was served when);
  config-only restore (a PAUSED agent stays PAUSED — status is operational
  state); idempotent no-op when the live config already matches the target
  (the publish GATE-1 symmetry, via the shared diff engine); the same P2002
  read-retry arbitration as publish; stored snapshots are re-validated with
  `validateForPublish` before they can flow back into a live agent; audited
  as `agent.rollback {fromVersion, restoredTo, newVersion}`.
- **Pure diff engine**: `src/lib/agent-diff.ts` — one law for two consumers
  (the history UI renders what restoring changes; the rollback route uses an
  empty diff as its no-op guard). Identity/status/version/timestamps are
  never diffs; null/""/undefined all compare as unset; JSON key order never
  registers as a change (stable stringify).
- **Version-history dialog**: an outline "الإصدارات" button in the agent
  workspace header opens a wide dialog — version listbox (v-badge, Gregorian
  timestamp, "الحالي" chip on latest) → per-field diff against the live
  config (labels reuse existing i18n keys; enum values localized; JSON blobs
  as `dir="ltr"` monospace; RTL-correct arrow) → gated restore with an
  AlertDialog whose copy states the restore is saved as a new version →
  toast + list refresh to the minted version. A "تعديلات غير منشورة" chip
  surfaces draft drift on the latest snapshot.
- **Verification**: 465 passed / 2 todo (+17), i18n 1733 = 1733 (+16), tsc 0
  errors, lint 0 errors; browser QA AR golden path with DB cross-check, EN,
  375 mobile (zero overflow), dark, zero console errors.

## [ISSUE-123] — 2026-11-20 — Analytics truth: FRT, grounded rate, appointment funnel, staff table (CLOSED)

- **First-response time (FRT)**: `/api/analytics/overview` now ships
  `responseTime { avgSeconds, medianSeconds, measured }`. Cohort =
  conversations created in the selected range (non-PLAYGROUND); per
  conversation, first VISITOR message → first AI-or-staff reply strictly
  AFTER it — the strict-after rule excludes the AI greeting that opens
  widget threads before the visitor asks anything. SQL-side CTE computes the
  delta (INTEGER ms → REAL seconds) so no BigInt crosses the boundary.
  Honest nulls when nothing in range was answered (never a fake 0s).
- **Cited-answer rate**: `groundedAnswers { total, grounded, ungrounded,
  ratePct }` — AI answers whose persisted `meta.citations` is non-empty.
  `json_valid` CASE-guard means a malformed meta row counts as ungrounded
  instead of 500ing the overview. This is the aggregate input ISSUE-125
  (knowledge-gap mining) builds on.
- **Appointment lifecycle funnel**: `appointmentsByStatus`, zero-filled in
  funnel order (REQUESTED → CONFIRMED → COMPLETED, with CANCELLED/REJECTED
  exits); relation filter mirrors `totals.appointments` so the five counts
  always sum to the headline number.
- **Staff performance table**: `staff[]` per member — replies
  (senderType AGENT, range-scoped; internal NOTEs excluded), distinct
  conversations replied in, and `assignedOpen` (point-in-time not-RESOLVED
  workload, intentionally not range-scoped). Zero-activity members stay
  visible with honest zeros; sorted replies-desc.
- **UI**: two new KPI StatCards (FRT via new `fmtDuration()` — Arabic
  ث/د/س units with Latin digits; hint uses the `pluralAr` 3-form grammar;
  cited-answers card follows the resolution-rate honest-null grammar), an
  appointment-funnel card in the journey-chip grammar (destructive exit
  dots), and a staff DataTable (role badges reuse `st.role*` labels,
  sortable end-aligned numerics, capped scroll, scope caption).
- **D12a ADR retraction**: DECISIONS.md D12 claimed pdf-parse v2 / mammoth
  parsing that was never installed. Index row corrected + D12a addendum
  added (marketing-honesty law); file ingestion remains ISSUE-129.
- **Verification**: 448 passed / 2 todo (+7 analytics-truth integration
  suite); i18n 1717 = 1717 (+19); tsc 0; lint 0 errors; browser QA AR+EN
  light+dark 1440 + AR 375 mobile (scrollWidth 375, zero overflow, zero
  errors) — evidence `audit/issue-123-*.png` ×4.

## [ISSUE-122] — 2026-11-20 — Inbox collaboration v1: labels, priorities, assign-to-member (CLOSED)

- **Labels (org taxonomy)**: new `Label` + `ConversationLabel` models (explicit
  join, denormalized `orgId`, composite PK, dual cascade) with a 50-labels-per-org
  cap and 10-per-conversation cap. Colors are THEME TOKEN keys (7 options)
  rendered via `color-mix(in oklab, var(--token) 14%)` — dark mode and contrast
  come from the token system; unknown keys degrade to primary. Roles: create +
  apply/remove = SUPPORT_AGENT; rename/recolor/delete = AGENT_MANAGER (delete
  cascades join rows, conversations untouched). Duplicate names race-resolve
  via the unique constraint (P2002 → 409).
- **Priorities**: `Conversation.priority` URGENT/HIGH/NORMAL/LOW (backfilled
  NORMAL). Signal, not sort: list order stays freshness (lastMessageAt); the
  flag glyph (destructive/warning tint) rides list rows + chat header with
  sr-only labels.
- **Assign-to-member**: `PATCH /api/conversations/[id]` accepts
  `assignedUserId` (member-of-org + acting-role validated — foreign ids 400,
  VIEWERs 400, null unassigns) alongside `priority` and `labelIds`
  (replace-set, deduped, org-scoped whole-reject). New
  `GET /api/conversations/assignees` projects id+name ONLY (least-privilege
  split from the ADMIN-gated /api/team; VIEWERs excluded). The existing
  assign-to-me quick action is untouched.
- **Server-side triage filters**: the inbox list honors `priority`,
  `assignedUserId=me|none|<id>`, and `labelId` (indexed) — pagination-safe,
  unlike the legacy client-side channel filter. UI: priority + assignee
  selects, one-tap label chip row, row/header decorations (label dots ≤3 with
  "+n" overflow, priority flag), details-pane editors (assignee select with
  "(أنت)" self marker, priority select, label picker popover with create +
  manager two-tap delete), 44px mobile touch targets throughout.
- **Audit trail**: `conversation.priority_set`, `conversation.labels_set`,
  `conversation.assign` (now with assignee metadata), `label.create/update/delete`.
- **Verified**: `bun run verify` 441 passed / 2 todo (423 + 18 new
  `tests/integration/inbox-collab.test.ts`), i18n 1698=1698 (+38−2), tsc clean,
  lint 0 errors; browser golden paths AR+EN, light+dark, 375/1440 — label
  create→apply, priority عاجل, assign to نورة, all three filters, zero console
  errors (audit/issue-122-*.png ×10). QA also caught and fixed a missing
  `inbox.labelAdd` dict key (raw-key render) before close.
- **Deferred honestly**: per-user assignment notifications (Notification model
  is org-wide), priority-as-sort-key (freshness order kept), teams/round-robin
  (separate roadmap row).

## [ISSUE-121] — 2026-11-20 — AI foundation: BM25/IDF retrieval + eval harness + provider/params fixes (CLOSED)

- **BM25/IDF retrieval (D36)**: replaced the IDF-less TF-cosine engine
  (`tfidf-v1`) with Okapi BM25 (`bm25-v1`, k1=1.2/b=0.75, probabilistic IDF)
  over the same Arabic normalization + bilingual expansion. Rare discriminative
  terms now outrank corpus-common ones — the exact failure mode the old scorer
  had. Live DB migrated via the reindex route (8/8 chunks, integer TF vectors
  verified); citation "تطابق %" normalized to a bounded 0–100 scale.
- **Retrieval eval harness (the D36 law)**: `tests/unit/retrieval-eval.test.ts`
  — 17 golden queries (MSA, Saudi/Gulf dialect وش/وين/أبغى, tashkeel/tatweel
  stress, EN→AR expansion, EN direct) at 17/17 hit@1, 3 must-MISS queries
  blocked by the threshold, BM25 core unit pins, and a before/after legacy
  comparison including an engineered IDF trap where legacy picks the wrong
  document and BM25 picks the right one. Every future retrieval change gates
  on this suite.
- **Provider-correctness bug fixed**: `summary.ts` called the z-ai SDK
  directly, bypassing `ai-provider.ts` — under `AI_PROVIDER=openai`,
  handoff summaries and suggested replies hit the sandbox SDK with no circuit
  breaker/retries/timeouts. All completions now go through the one adapter;
  the redundant `zai()` accessor deleted.
- **Agent generation params now real**: `Agent.temperature`/`model` were
  stored + publish-validated but never read (hardcoded 0.7) — now honored
  (clamped 0–2; "auto" model → global default; concrete models honored by
  OpenAI-compatible providers). Existing agents move to their stored 0.4 —
  the value the wizard has displayed all along.
- **Honesty fixes**: TASKS.md SLICE-C no longer claims pdf-parse/mammoth
  parsers that don't exist (file upload remains ISSUE-015); schema type
  comment corrected; threat-model §7 stale rows resolved (D30 token claim,
  middleware→proxy path); issue-014 model count 21→22.
- **Verified**: `bun run verify` 423 passed / 2 todo (397 + 26 new), tsc
  clean, lint 0 errors; live golden paths after reindex — AR "كم سعر الشحن
  داخل الرياض؟" → grounded "20 ريالًا خلال 24 ساعة" with 6 citations in the
  inbox, EN "how much is shipping to my address in Riyadh?" → grounded "20
  SAR" via bilingual expansion; zero page/console errors, no overflow
  (audit/issue-121-*.png ×5).

## [ISSUE-120] — 2026-11-20 — Upgrade mission Stage 0: audit + roadmap (CLOSED)

- 3 parallel read-only audit agents (AI intelligence · product capabilities ·
  infrastructure & security) produced evidence-backed existing-vs-missing
  matrices against the user's Chatbase-class upgrade mission. Verdict:
  preserve the modular monolith; gaps are additive. Full deliverable in
  `issues/closed/120-upgrade-mission-stage0-audit.md` — architecture
  assessment, feature matrix, ranked tech debt + security risks, staged
  roadmap (ISSUE-121…131 + existing open issues), recommended ADRs (D36
  written; D37–D39 deferred to their issues), dependency/migration plan.
## [ISSUE-118] — 2026-11-19 — Global positioning pass 2: full-site excellence (CLOSED)

- **Hero ↔ live-demo coherence (priority 1)**: the hero mock's shipping
  answer (25 SAR / free over 200) contradicted the real public-demo agent's
  knowledge (20 SAR in-city / free over 300) — aligned the mock to the
  agent so "جرّب الوكيل مباشرة" opens exactly what the preview promised
  (live-verified: widget answers "20 ريالًا" for the in-city question).
- **Demo agent de-region-locked**: demo.ts knowledge said "لا نقدم شحنًا
  دوليًا حاليًا" and the seeded Bahrain conversation was a refusal — now
  Gulf shipping 30 SAR (2-3 days) + international from 60 SAR (5-10 days);
  demo org cascade-deleted so the widget self-heal re-seeded everything
  (live-verified: Bahrain question → positive cited answer with source
  chip).
- **Fusha + terminology (priority 3)**: أكيد ×2 → بالتأكيد؛ "حلو، أبغى
  أطلب" → "حسنًا، أريد طلب"؛ "تمام!" → "رائع!"؛ "قبل ما تبدأ" → "قبل أن
  تبدأ"؛ "هل يقدر موظف بشري يتولى" → "هل يستطيع موظف بشري أن يتولى"؛
  "جاهز تخدم" → "جاهز لخدمة". نشاطك unified across section titles;
  floatWhatsapp "وضع التجربة" → "قيد الاعتماد" (the word تجربة
  triple-meant trial/sandbox/playground).
- **Repetition cuts (priority 2)**: the "5 minutes" claim rendered on 5
  surfaces — cut from the comparison cell and final CTA (facts band, FAQ
  help card, login keep it); cmpS2W/faqA4 verbatim Arabic duplicate varied;
  solEcomA dropped its SAR price.
- **CRO honesty (priority 4)**: popularBadge → "الموصى به"/"Recommended"
  (page discloses no customers — a popularity claim self-contradicted);
  comparison row 4 tier-lock claim → complexity/cost (fair to
  Intercom/Zendesk-class); feature6Title → "شفافية الاستخدام"; the
  unenforced "lead capture starts on Growth" claim dropped from FAQ A6 +
  GROWTH plan features (no server-side gate exists — the audit's one
  genuine honesty gap); pricingCurrencyNote "الأسعار بالريال السعودي" /
  "Prices in Saudi Riyal (SAR)" added to pricing footnotes; solutions
  data-mocks now carry the sampleCaption disclosure; langBtn shows
  endonyms (English / العربية); resetNote "(بتوقيت الرياض)" → "(UTC+3)";
  trustPricing orphan key removed.
- **Global-readiness infra (priority 6)**: numberLocale()/dateLocale()
  helpers centralize ~9 duplicated Intl locale ternaries; share-page
  timestamps fixed from bare "ar" (Arabic-Indic digits ٢:٣٥ — violated the
  Latin-digits standard); phone-PII redaction broadened from Saudi-only to
  layered E.164 + national patterns (+1 test); first-visit
  Accept-Language middleware negotiation (cookie-gated, same-render EN,
  live-verified); chart tooltip digits pinned en-US.
- **Verification**: verify 393/2 todo (392 baseline + 1 new); i18n:check
  1662 = 1662 (−1 orphan +1 currency note); browser AR/EN × 375/768/1440
  overflow CLEAN, language toggle both directions, EN header negotiation
  live, demo golden path cited answer, zero page/console errors. Evidence:
  audit/issue-118-*.png ×6.
- **Backlog (deliberate, documented in issue file)**: /en URL routing +
  hreflang for indexable EN SEO; multi-currency display; per-org timezone
  threading (DB column exists); Hijri-vs-Gregorian billing renewal quirk
  (pre-existing, flagged).

## [ISSUE-117] — 2026-11-19 — Global positioning + landing polish (CLOSED)

- **De-market-bound the identity** (7 bilingual key pairs): heroBadge
  "سعودية أولًا 🇸🇦" → "من السعودية إلى العالم 🌍" / "Saudi-first" → "From
  Saudi Arabia to the world"; heroTitle2 "لمسة سعودية" → "بالعربية الفصحى
  والإنجليزية" / "Saudi touch" → "in Arabic & English"; metaDescription,
  trustPricing, cmpS2W currency-neutralized; faqQ1 "اللهجة السعودية" →
  "اللهجات العربية"; showWidgetQ/A mada → universal payment methods;
  heroUrlPill .sa → .com. Deliberately KEPT: "Made in Saudi Arabia"
  footer (origin fact), hero Riyadh/SAR sample (Arabic-capability demo),
  SAR pricing display (honest billing currency) — origin story, not a
  market bound.
- **CRO**: ctaDemo → "جرّب الوكيل مباشرة" / "Try the live agent" (signals
  the real sandboxed demo); hero trust chips swapped to the canonical SaaS
  objection trio [no-card · no-code · free-trial] — the old trio
  duplicated the facts band directly below (5-minute + bilingual), an
  adjacent-adjacent repetition the no-duplicate-adjacency law forbids.
- **Fusha polish**: 3 illustrative persona quotes smoothed (صار/يجاوب/سلس →
  أصبح/يجيب/بسلاسة); hero colloquial chat input kept — it demos dialect
  understanding.
- **Payments copy**: pricingPayNote → "الدفع الإلكتروني قريبًا" / "Online
  payments coming soon" — agrees with the Stripe showBilling note; the
  Saudi PSP (mada) plan stays in the app's billing notes, off the
  marketing surface.
- **Verification**: verify 392/2 todo = baseline; i18n 1662=1662; browser
  AR/EN × 375/768/1440 zero overflow, badge single-line at the longest
  string, demo golden path opens the live widget, zero page/console
  errors (audit/issue-117-*.png). Competitor structure from ISSUE-108's
  16-search research kept — this pass applies the global lens on top.

## [ISSUE-116] — 2026-11-19 — Hotfix: vendor `shadcn/tailwind.css` (ISSUE-115 regression) (CLOSED)

- **User-reported blank preview** → every route returned 500:
  `CssSyntaxError: Can't resolve 'shadcn/tailwind.css'`. Root cause chain:
  ISSUE-103 added `@import "shadcn/tailwind.css"` to `globals.css` alongside
  the `shadcn@4.23.0` dep; ISSUE-115's dead-code auditor resolved only
  JS/TS import surfaces, judged the CLI package "invoked via `bunx` — not a
  runtime dep," and purged it; turbopack's warm dev cache kept serving the
  previously compiled CSS so ISSUE-115's browser QA passed — the breakage
  surfaced on the next cold dev-server start.
- **Fix**: vendored the purged version's `dist/tailwind.css` (shadcn@4.23.0,
  byte-exact from the npm tarball) to `src/styles/shadcn-base.css` with a
  provenance header (origin, rationale, upgrade path); `globals.css` imports
  the local file. Chosen over re-adding the dep: the `shadcn` package is a
  30+-transitive-dep CLI (babel, ts-morph, execa, MCP) whose only consumed
  artifact here is one CSS file — vendoring makes it git-tracked and immune
  to node_modules reinstalls (deterministic-over-runtime, trust pyramid).
- **Verification**: `GET /` 500→200; compiled CSS contains the vendored
  surface (accordion keyframes, 9 `data-*` custom variants — 168 source
  usages, `shimmer*`/`scroll-fade*`/`no-scrollbar` utilities); verify
  392/2 todo = baseline; i18n 1662=1662; tracker PASS; browser AR/EN ×
  1440/768/375 zero page/console errors (evidence `audit/issue-116-*.png`).
- **Lesson recorded** (issue file): dependency audits must cover ALL import
  surfaces — TS/JS `import`, CSS `@import`/`@tailwind`, config references —
  and a `bun install` + cold dev-server restart smoke belongs in the
  dep-purge checklist, because warm-cache QA masks exactly this class of
  breakage.

## [ISSUE-115] — 2026-11-19 — Repository excellence: audit, remediation & handoff (CLOSED)

- **Two parallel read-only auditor agents** preceded any change: (1) dead-code &
  docs-accuracy — full import-graph resolution across 233 targets (src + tests +
  scripts + registry + examples, `@/` alias + relative + dynamic imports),
  registry-shipped vs app-orphan separation, doc claims checked line-by-line
  against reality; (2) security & config hygiene — secrets scan (tracked files +
  full git history), auth/session/CSRF/rate-limit review, CSP liveness probed
  against the running server, dependency risk, config footguns.
- **Baseline recorded pre-change**: clean tree @ `2582d32`; `bun run verify` →
  lint 0 errors / tsc 0 / 392 passed + 2 todo — post-change results identical.
- **Dead code deleted** (every deletion verified zero-referenced first):
  `src/lib/server/sentiment.ts` (created by an archived agent task, never wired
  into chat-engine/analytics), 6 UI primitives with zero importers and not in
  the registry catalog (`aspect-ratio`, `drawer`, `menubar`,
  `navigation-menu`, `pagination`, `slider`), 4 orphan exports (`recordUsage`,
  `parseJsonSafe`, `fmtCompact`, `fmtTime`) + the orphaned `parseJson` import
  in `ai.ts` (caught by lint on the first post-change verify — exactly the
  deterministic-gate discipline the constitution mandates). **Kept**
  `src/lib/server/storage.ts`: open ISSUE-015 documents it as the planned
  object-storage interface (git-restorable either way, but external contracts
  win over tidiness).
- **CSP single source of truth**: removed the stale `Content-Security-Policy`
  entry from `next.config.ts` `securityHeaders`. ISSUE-009 shipped nonce +
  `'strict-dynamic'` via `src/middleware.ts` + `src/lib/csp.ts`, but the old
  config entry (with `'unsafe-inline'` and a "nonces are follow-up debt"
  comment) survived as a silent fallback: had the middleware ever been removed
  or its matcher narrowed, prod would have quietly downgraded with no test
  failing. Live-verified post-change: the served CSP is the middleware's
  (dev policy with `unsafe-inline`+`unsafe-eval` under `next dev`, exactly per
  `csp.ts`), the other four security headers still arrive from config.
- **Auth hardening**: login/register/demo-login no longer echo the raw session
  `token` in the JSON body — the client is cookie-only (D30) and nothing
  consumed it; an XSS-readable credential in the body is exactly what D30
  removed from localStorage. `auth-flows` test repinned from
  `expect(body.token).toMatch(/.+/)` to `expect(body.token).toBeUndefined()`
  (regression pin), `api.ts` response types updated. `cookieFlags()` now gates
  `x-forwarded-proto` on `TRUST_PROXY` (same F-05 trust model as `clientIp()`;
  default `true` behind our gateway → zero behavior change).
- **30 unused dependencies purged** (`bun install`: "Removed: 30"): 25
  individual `@radix-ui/react-*` packages fully shadowed by the unified
  `radix-ui` package (kept only `react-direction` + `react-slot`, the two with
  direct importers), `uuid` (crypto.randomUUID/uuid-free codebase),
  `@reactuses/core`, `shadcn` (CLI invoked via `bunx` per the documented
  workflow — not a runtime dep), `sharp` (zero `next/image` usage anywhere),
  `vaul` (sole consumer `drawer.tsx` deleted in the same change). Explicitly
  **kept** despite zero static imports: `redis` and `@sentry/nextjs`
  (documented optional production deps, dynamically imported behind
  `REDIS_URL` / `SENTRY_DSN`).
- **Repo hygiene**: empty `mini-services/` directory removed (untracked, only a
  `.gitkeep`) together with its references (README project structure,
  tsconfig `exclude`, constitution A4 reworded to "any sandbox mini-service
  communicates via …").
- **Doc truth pass — 10 stale facts fixed**: README demo credential
  `admin@wasil.ai` → `workspace-admin@wasil.ai` (the seeder deletes the old
  row — the login page's demo-persona buttons show the new one, verified in
  browser); "shadcn/ui (New York)" → "(radix-nova preset)" in README + AGENTS;
  watchdog section rewritten (the 768MB V8 heap cap no longer exists — `:3000`
  serves the standalone artifact via `serve-production.sh`; log rotation is
  `dev.log.1` not `dev.log.prev`); AGENTS dict-module count 15 → 18; registry
  catalog "animated-grid-pattern" → "shimmer-button" (file deleted in
  ISSUE-092); readiness-checklist D34 → D35 and its §7 "linked from README.md
  API section" claim made true by adding the `docs/api/` row to the README
  documentation table; memory-pressure runbook diagnostic dropped the phantom
  `max-old-space-size` target; constitution A4 CSP pointer corrected to
  `src/lib/csp.ts`; `next.config.ts` OOM comment lost its stale 768MB clause.
- **Verification**: `bun run verify` green (lint 0 errors — 20 pre-existing
  warnings unchanged, tsc 0, 392 passed / 2 todo — identical to baseline);
  `bun run i18n:check` 1662 = 1662; `bun run tracker:verify` PASS;
  `bun run mission:reconcile --with-tests` stamp advanced. Browser QA on :3000
  (running `next dev` fallback — source changes live): landing AR-RTL 1440,
  demo-login golden path **validating the token-free auth responses
  end-to-end** (httpOnly `wasil_session` cookie set, dashboard + sidebar +
  quota render), EN-LTR app 1440, mobile 375/390 zero horizontal overflow,
  public widget `/chat/public-demo` clean, zero page errors; CSP single-source
  live-verified via `curl -I`. Evidence: `audit/issue-115-*.png` (6 files).
- **Independent final review**: reviewer agent (no implementation involvement) inspected
  the complete staged diff (36 files: 22 modified, 7 added, 7 deleted) and independently
  re-ran every deterministic gate — verdict **APPROVE-WITH-NITS**; all 4 nits fixed
  pre-commit (`api.ts` demoLogin stale `token` type, duplicate/mislabeled 375 evidence
  re-captured, `server-down.md` phantom `dev.log.prev` refs → `dev.log.1`, evidence-file
  counts corrected). Optional follow-up logged: extend the token-absence pin to
  register/demo-login bodies (P3).

## [ISSUE-114] — 2026-11-19 — Documentation audit & streamline: essential core files only (CLOSED)

- **Audited by a 2-agent team** (read-only): content classifier (KEEP/MERGE/DELETE
  verdict per file, duplication + staleness analysis) and cross-reference mapper
  (every doc path reference in src/scripts/tests/CI/state.json/issues — the
  safety net for every move).
- **Deleted byte-identical duplicates**: `issues/COVERAGE_MATRIX.md` and
  `issues/REPOSITORY_ASSESSMENT.md` (md5-identical to the frozen
  `docs/archive/` copies); ISSUE-036's reference repointed to the archive copy.
- **Deleted 99 unreferenced `audit/*.png`** (~10MB freed; 34MB → 24MB. Keep-set
  derived from every glob/brace/exact reference in mission/state.json, issues/,
  docs/ — mission-*, issue-108/109-*, landing-v2-*, v2-*, wave-f-*, 8 named
  wave-r-*/b4b/landing-current; all 3 evidence subdirs kept; an initial
  regex flaw wrongly caught 8 named files — caught in pre-commit review and
  restored, final count cross-checked against the independent auditor's 99).
- **Archived closed-issue one-off reports** (docs/ → docs/archive/):
  `multi-instance-audit.md` (017 — constraints live in D22/D31),
  `shadcn-mission-report.md` (084 — rules consolidated into AGENTS.md/D24/D25),
  `help-content-map.md` (maps a corpus ISSUE-107 deleted),
  `i18n-server-messages.md` (commit-pinned snapshot, self-drifting).
- **Archived ISSUE-104 specs** (root → docs/archive/): `UX-RESEARCH.md` +
  `DESIGN-DECISIONS.md`. The living **honesty law** extracted first into the new
  compact **`docs/marketing-honesty.md`** (binding claim table + standing
  rules; update-in-same-change rule for ISSUE-027/028/029/030).
- **Archived agent working notes**: `agent-ctx/*.md` →
  `docs/archive/agent-ctx-2026-11/` (established pattern); empty dir removed.
- **10 code comments repointed** (hero, site-header, proof-band, showcase,
  features, how-it-works, globals.css) → `docs/marketing-honesty.md` or the
  archive copies — zero dangling references.
- **Maps refreshed**: README docs map (honesty-law row added, ADR index
  corrected to D1–D35), `docs/TASKS.md` verification block (i18n 1662,
  tracker next-free 115), issues/README next-free line + master-index row.
- **Verification**: tracker:verify PASS · mission:reconcile no-drift ·
  verify exit 0 (392/2 todo) · i18n 1662=1662 · browser smoke clean.

## [ISSUE-113] — 2026-11-19 — Landing review pass 3: ultra-short copy + visual-first sections (CLOSED)

- **Reviewed by a 2-agent team** (user directive: "review with agents and
  continue" + "ultra short and clear in English"): REV-A copy (243 keys /
  1,298 EN words measured; 59 keys touched, −175 EN words ≈ −14% page-wide;
  AR tone outliers, CTA-verb drift, EN filler cadence) and REV-B
  visual/layout (code + VLM screenshot cross-check; 5 REDESIGN verdicts +
  quick-win list; "AI imagery NOT needed — structural fixes only").
- **Copy wave (3-a, dict single-writer)**: 53 values rewritten AR+EN
  lockstep; **11 keys deleted** (feature1–6Desc paragraphs, pricingNote →
  split, showWaConnect, chartSampleNote, trustHandoff, bentoArQ), **5 added**
  (pricingVatNote + pricingPayNote chips; locale-invariant bentoArReply /
  bentoEnReply + specTagAr/En for the bilingual specimen). Parity
  **1662=1662**. faqA6 fragmented to 3 scannable facts; hero EN headline to
  "Hire an AI employee — 24/7".
- **Layout wave (3-b)**: **ProofBand** card-wall → unboxed divider stat rail
  (StatTile `variant="rail"`); **Features** — 6 paragraphs deleted, visuals
  bottom-anchored, Arabic tile → **bilingual AR/EN specimen** with dir
  guards; **HowItWorks** — timeline rail behind chips + mobile vertical rail,
  "/ 4" fraction dropped, step-2 boxed; **Showcase** — Item-kit rows with
  status LEDs (live / sandbox-honesty / Braces) tied to mock layers, API
  fragment layered into the stack; **Comparison** — **visible-dimension
  scorecard** (3-col, labels visible, mobile mini-cards).
- **Quick-wins wave (3-c)**: hero 3 chips (375 pyramid, `text-pretty`);
  solutions 2-col stage; pricing ≤5 rows + merged `border-t` footnote row;
  FAQ first-open; footer `pb-16` FAB clearance; header gap + 3px underline;
  testimonials `md:text-2xl` + role Badge; dark tint bumps.
- **Post-VLM fix round**: timeline hairline re-spanned chip-center-to-center
  (no dangling); proof cells `lg:flex-1` even; LEDs size-2 + ring glow;
  specimen tag contrast. All re-verified PASS. (VLM Arabic-OCR "typo" was a
  misread — dict verified correct; first "dark" pass invalid until the
  theme toggle was used.)
- **Verification**: `bun run verify` exit 0 (392/2 todo); i18n 1662=1662;
  lint 0 errors; tsc clean; browser AR/EN × 375/768/1440 × light/dark —
  zero overflow, zero page errors; VLM dark review **9/8/9/9**.

## [ISSUE-112] — 2026-11-19 — Landing review pass 2: 3-agent audit synthesis (CLOSED)

- **Reviewed by a 3-agent team** (user directive: "review with agents and
  continue"): REV-A copy (20 findings — locale drift, repetition,
  translationese pocket, 2 contradictions), REV-B visual/layout (md bento
  hole, invisible banding, bubble overuse, weak proof tiles, text-wall FAQ),
  REV-C IA/conversion (mid-page dead zone, TRIAL-card/FAQ honesty clash,
  security misplaced, try-promise CTA mismatch). Synthesized into one plan,
  implemented by 2 parallel fix agents + lead.
- **Copy wave** (20 AR+EN rewrite pairs): honest hero dialect claim both
  locales; **faqA6 states the GROWTH gating explicitly** (trial promise and
  paywall now agree); no-code chip no longer contradicts the one-line-of-code
  step; translationese fixed (درّبه على نشاطك، فرز العملاء الجادين، بلا
  اجتماعات إعداد); footer re-angled to outcomes; TRUST_QUOTES 6→4 (one per
  vertical, duplicate stories cut). −8/+3 keys, parity 1668=1668.
- **Layout wave**: bento md hole fixed (measured); banding made visible
  (bg-muted + hairlines); bubble grammar 8→6 (playground → grounded-answer
  verification mock; showcase WA thread → channel-status card); proof tiles
  bigger + chart-tinted; comparison de-noised (6 dup icons, fold marker,
  summary sentence deleted; panels enter from opposing edges; CTA opens the
  demo widget); hero console echo hidden < sm; testimonial quotes to text-sm.
- **Section upgrades**: **Solutions → Tabs explorer** (scrollable row < lg,
  240px sidebar at lg, per-vertical stage + demo CTA — the mid-page ask; tabs
  row start-edge bug found in verification and fixed: x=−213 → 19);
  **Pricing → paid ladder** (TRIAL card → honest trial banner; 3 cards;
  security chips + Stripe status moved from showcase to a trust flank under
  the grid; GROWTH hover lift); **FAQ → split layout** (accordion + sticky
  help card carrying faqSub + /help + the re-homed 5-minute fact);
  **Showcase → channels-only**.
- **Verification**: `bun run verify` exit 0 (392/2 todo); i18n 1668=1668;
  browser E2E AR/EN × 375/768/1440 × light/dark (dev-server fallback on
  :3000, artifact restored after) — zero overflow, tabs/demo-widget/login
  golden paths green, bento rows measured complete at 768; VLM natural-scale
  reviews: pricing ship-ready, dark mode CLEAN; the one real VLM-surfaced
  defect (tabs edge-clip) fixed and re-measured.

## [ISSUE-111] — 2026-11-19 — Landing copy + visual + layout overhaul: less writing, more visuals (CLOSED)

- **Planned by a 3-agent team** (user directive: copy best practices + fewer
  words + more visuals + fix poor section layouts): T1-a copy lead (claim
  budgets: "5 minutes" 4→2, "no code" 4→2, WhatsApp-sandbox 5→3,
  hidden-fees 4→1; per-key rewrite table), T1-b layout auditor (live
  1440/375 AR/EN measurement — Testimonials 4/10, Solutions 5/10,
  Comparison 5/10 the worst; chat bubbles in 5 sections; the comparison
  table was the only mobile horizontal-swipe surface: 620px in a 343px
  frame), T1-c creative visual director (per-section code-drawn visual
  specs, all token-colored + RTL/theme-safe).
- **Copy wave (−~20% visible words, AR+EN lockstep, parity 1673=1673):**
  heroSub 24→13 AR words; **7 section subs deleted** (titles self-sufficient);
  every card string → 4–9-word fragments; comparison cells → short phrases
  (cmpS* keys) with sr-only capability labels preserving the SR matrix;
  FAQ answers tightened; finalCta re-verbbed ("أنشئ وكيلك الآن"); footer
  tagline + meta description de-channelled; **testimonial quotes → one
  sentence each** (unverifiable traction phrasing removed; disclosure
  stays). −25 keys deleted, +46 new.
- **Features bento now demonstrates:** outcomes conversion funnel (3 tinted
  tiers + count chips, sample-labeled), segmented عربي/EN language pill,
  knowledge-source chips (links/Q&A/text — deliberately NO upload icon),
  permission switchboard with the honest OFF row (no marketing messages),
  AI→human handoff strip with "AI paused" pill, usage-gauge arc +
  clear-invoice chip.
- **Comparison → split scorecard:** two panels in one card — Wasil half
  elevated/brand-tinted with check rows, "global platforms" half flat/muted
  with minus rows; the mobile swipe-scroll is GONE (panels stack); panels
  demoted from section→div (no nested landmarks).
- **How-it-works → build rail:** steps de-carded; each step carries a
  micro-mock of its real surface (builder form with focused-field caret,
  source chips, playground exchange + lang pill, site+widget browser mock
  with locked yourstore.sa pill); BuilderMock retired with zero orphaned
  dict keys.
- **Solutions → four storefronts:** per-vertical chart-token industry bands
  + watermark glyphs + DISTINCT mocks (ecom keeps the page's one remaining
  scenario chat; realtor a listing card; pro a captured-lead card;
  appointments a booking confirmation) + success outcome chips — the
  chat-bubble motif drops from 5 sections to 3.
- **Pricing → metered ladder:** quota icon strips (agents/messages/sources/
  members) rendered from PLANS at runtime (cannot drift from plans.ts),
  GROWTH takes the feature-ring + accent hairline, three stacked footnote
  blocks consolidated into one quiet row.
- **Testimonials → quote spread:** featured large-quote card (watermark,
  accent attribution bar) + five compact hairline rows — the audit's worst
  section gains a landing point and −124px.
- **Final CTA → closing exchange:** "متى أقدر أطلق وكيلي؟" → "الآن — خلال
  5 دقائق على موقعك", "الرسالة التالية لك" caption + resting typing dots,
  primary CTA becomes a Send button — the visitor's reply IS the conversion.
- **Hero chat craft:** browser-chrome bar (window dots + locked URL pill —
  "on YOUR website" context), real bubble tails, mock timestamps, avatar
  ring + online dot, WhatsApp-echo read-receipt (muted gray, never on the
  website card). **Rhythm:** py beats varied page-wide (metronome killed),
  editorial typographic heads on How/Solutions, proof-band tinted icon
  chips, footer CTA strip retired (FinalCta owns the last ask).
- **Verification:** verify exit 0 (392/2 todo, lint 0E/20W, tsc clean) ·
  i18n 1673=1673 · tracker PASS · impeccable detector zero findings ·
  browser E2E on a temp :3100 dev server (the :3000 surface serves the
  production artifact per D18b/D23 — next platform publish picks this up):
  AR/EN × 1440/375 × light/dark, zero horizontal overflow, zero page
  errors; signup routing, demo-widget open, FAQ accordion all live-verified;
  mid-page section heights −700px while gaining six new visual systems;
  3-pass VLM design review (19 viewport screenshots, sections 6–9/10).

## [FINAL-QA] — 2026-11-18 — Final consistency wave: dual-agent audit, funnel-truth coverage, demo-workspace labeling, touch-target sweep

- **Dual-agent final audit (per "review with subagent" protocol):** F-A
  (implementation audit — playground isolation, Mission gating, billing
  three-state, WhatsApp honesty, funnel events, handoff state machine,
  onboarding reliability, idempotency) verified all 8 areas against code with
  file:line evidence — **zero P0s**; F-B (honesty/UX audit — marketing claims,
  billing/channels truth, i18n parity, legal pages, empty/loading/error states,
  touch targets/RTL, demo-data honesty, dead functionality) — **clean except
  one P1** (demo data unlabeled inside the workspace) and a P2 touch-target
  cluster. Three funnel-coverage P1s from F-A fixed below.
- **Funnel truth — conversation_started had no live writer:** the taxonomy
  listed it but only the demo seeder emitted it. New shared
  `noteLiveConversationCreated()` (analytics-events.ts) now fires
  `conversation_started` + first-org `first_live_conversation` from every LIVE
  conversation creation point — widget session route, engine fallback-create
  (API one-shots), WhatsApp thread resolution — with PLAYGROUND/WHATSAPP_SIM
  filtered at the helper. Live-verified: widget handshake → entityRef-matching
  event row.
- **Funnel truth — first_live_conversation was widget-only:** WhatsApp-first
  and API-first orgs never registered the "first customer conversation"
  journey step (it fired only in the widget session route). Now channel-neutral.
- **Funnel truth — limit_reached missed route-level quota walls:** the widget
  message route and v1 REST API returned 429 before the engine ran, so the
  upgrade-moment event only fired in the engine's race window. Both walls now
  emit (monthly-quota only; daily rate caps deliberately excluded — they are
  abuse limits, not plan limits).
- **Demo-workspace honesty (P1):** inside the seeded demo workspace, KPIs and
  inbox threads presented as real business data. The org switcher now carries a
  persistent "مساحة تجريبية / Demo workspace" chip (single-org, multi-org
  trigger and dropdown rows) and the analytics header a muted
  "بيانات تجريبية" caption with flask icon — wiring the previously-dead
  `toast.demoLoaded` key. demo.ts backfills `isDemo` on legacy-seeded orgs.
- **Touch targets (P2 cluster, A17 pattern `size-11 sm:size-7`):** inbox
  contact copy buttons + wa.me anchor, chat-bubble shared copy (missed by the
  audit — found in live QA), playground/source-preview/publish copy buttons,
  markdown code-copy, billing meter retry, appointments hint dismiss, and the
  shared data-table search input + columns trigger. Browser-verified 44×44 at
  375px (DOM-measured), layout intact, zero horizontal overflow.
- **Verification:** `bun run verify` 392 passed / 2 todo · i18n 1649 = 1649 ·
  lint 0 errors (20 pre-existing warnings) · tsc clean · tracker PASS ·
  `mission:reconcile --with-tests` green (stamp 748ed4d, 0 demotions).
  Browser QA (audit/final-qa/): demo chip AR/EN desktop+mobile drawer,
  analytics caption AR/EN light/dark/mobile, mobile inbox chat+details 44px
  targets, dark-mode analytics, no page errors, dev.log clean (all 200s).
  One VLM "Take over overlap" claim disproven by DOM measurement (8px gap).

## [ISSUE-110] — 2026-11-18 — Saudi-first product completion: 9-phase plan implemented + 3-agent review wave + funnel measurement (CLOSED)

- **Review wave first (per protocol):** UX lead (18 screenshots + live 375/1440
  AR/EN checks), code-correctness lead (6 commits vs acceptance criteria —
  scorecard: everything PASS except one S0), mechanical inventory (verify suite
  + event coverage + docs gaps). Verdicts: the six commits are substantively
  correct; the real defects were one S0 (wizard draft resume), two S1s (raw
  i18n keys in the inbox; widget chrome not localized), a failing
  tracker:verify (108/109 missing index rows), one contradictory Stripe
  promise in the help FAQ, and 12 missing PHASE 7 funnel events.
- **S0 — wizard draft resume:** re-entering the wizard after Preview minted a
  second DRAFT (each counting against plan quota). The wizard now surfaces the
  newest org DRAFT on open ("لديك مسودة وكيل غير مكتملة") with one-tap resume
  (fields prefilled from the persisted row, lands on the knowledge step,
  `ensureCreated` PATCHes the same agent) or an explicit fresh start.
  Browser-verified golden path: banner → resume → prefill → step-3 landing.
- **S1 — i18n key leak:** the inbox shipped literal "chatfix.chat.copyMessage"
  tooltips/toasts (dict merges at root; call sites used the module prefix).
  Fixed in chat-bubble + both inbox panes; NEW source-scan regression lock in
  i18n-parity.test.ts fails any `t("<module>.…")` prefix on a root-merged dict
  (negative-tested by construction — the fixed sites are the scan's targets).
- **S1 — widget localization:** the customer-facing widget rendered English
  chrome around Arabic conversations (labels keyed off page-`dir` at load).
  Config API now ships `lang` (agent.defaultLanguage); widget.js re-derives ALL
  chrome via `applyLang()` + a `.w-rtl` class flip (direction, bubble tails,
  send-icon mirror, rating-row side). Browser-verified on 375px AR.
- **UI S2 wave:** publish toast top-center + width-capped (was covering the
  setup summary and clipping off-edge); agent header has ONE filled primary
  (Publish); billing sandbox banner gated on `plans.isSuccess` (no more
  phantom banner during API outages); unavailable-mode TRIAL dialog copy
  honest (`bl.confirmDescUnavailable`); plan/Contact buttons h-10;
  internal-note switch ≥44px; conversation-pane aria-label state-bound;
  mission-panel command token `dir="ltr"` (was bidi-scrambled across 3 lines),
  labeled skeletons replace the mid-load blur, chip heights normalized;
  hero mockup feed/bubble/card fixes (no clipped demo copy); H1 accessible
  name spaced; login fields unified 44px + all auth links ≥44px hit areas;
  help-FAQ Stripe promise rewritten mode-aware; pricing self-serve note
  softened. Leads/contacts `TableSkeleton` renders caller headers verbatim —
  fixed the React `<th>`-in-`<th>` nesting warnings the dev overlay flagged
  live ("2 issues").
- **Server hygiene (review findings):** belt-and-suspenders PLAYGROUND
  exclusion on /api/leads (+export) and /api/appointments (null-conversation
  manual rows kept visible); PDPL full JSON export documented as intentionally
  including playground threads (data-subject completeness — the live customer
  CSV still excludes them); tracker index rows for ISSUE-108/109 repaired
  (tracker:verify PASS again).
- **PHASE 7 — funnel measurement:** `analytics-events.ts` (best-effort emit +
  org-scoped first-occurrence) wires 12 events: signup_completed,
  first_source_added, source_processing_failed, first_grounded_answer,
  agent_published (version-minting only), widget_installed +
  first_live_conversation (widget handshake), handoff_requested/accepted/
  completed (AI escalation / takeover / human-owned resolve), limit_reached
  (quota walls, live only), upgrade_started/completed (subscribe + billing
  webhook; sandbox apply completes locally — honest, no charge). Sandbox turns
  emit nothing (isolation law holds). Surfaces: tenant "رحلة إعداد المنتج"
  journey card on analytics (AR+EN, first-occurrence dates) +
  `/api/platform/funnels` (platform-admin; 5 funnels as distinct-org step
  counts, demo orgs excluded; visit_to_signup honestly reported unavailable —
  no marketing beacon, nothing fabricated). signup_started documented as
  folded into signup_completed (single-step registration; separate moment
  needs a schema change — avoided by policy). Demo seed now tells the intended
  story (6 journey rows, idempotent fresh-org path). +7 integration tests.
- **Verification (final state):** verify exit 0 — eslint 0E/20W,
  tsc clean, vitest **392 passed / 2 todo** (was 385); i18n-check **1648=1648**
  (was 1631); tracker:verify PASS (109 rows, next-free 111); browser QA
  AR/EN × 375/1440 across landing/widget/login/console/inbox/billing/
  analytics/leads/appointments/settings/mission (25 evidence files in
  audit/mission-110/); dev-overlay nesting warnings reproduced and fixed;
  demo org reseeded for the journey rows; test draft cleaned up.

## [ISSUE-107] — 2026-11-17 — Product & UX/UI full-journey audit: fixes shipped + consolidation + improvement plan (for approval)

- **Three read-only audit agents** (journey/pages, UX/UI systems, docs consolidation) + a
  lead browser pass. Verdicts: design laws overwhelmingly held (RTL 0 violations, color
  0 violations, kit discipline OK, dark mode token-complete) — the real defects were
  cross-surface contracts, honesty copy drift, and scattered materials.
- **Honesty fixes:** landing no longer claims file upload (feature3Desc/faqA2/trial-quote
  AR+EN — no multipart exists; file upload lands with ISSUE-015); onboarding
  "Publish the website widget" relabeled to its real semantics (publish your first
  agent); knowledge step mentions links/text not files; BUSINESS pricing card now
  discloses the in-app self-serve path; leads export honors its status filter
  (was silently a full-org dump); help FAQ wizard answer corrected (5→6 steps) and
  WhatsApp answer aligned with the actual phone+displayName form.
- **Journey fixes:** team invites now work for EXISTING accounts — POST /api/team/accept
  (email-bound, hash-at-rest, plan-cap defense, idempotent, audited as team.accept) +
  one-click accept card on /login?invite= for signed-in users (the token used to be
  silently dropped); new all-roles Account view (user menu → Account settings) exposing
  the requireUser() security endpoints (password/2FA/sessions) that the ADMIN-gated
  Settings hid from SUPPORT_AGENT/AGENT_MANAGER/VIEWER; onboarding checklist says WHY
  a gated step has no Start button; viewer-empty hero no longer instructs an action the
  role cannot take; create-org trap gains a sign-out escape; appointments got its
  loading skeleton (empty-state flash killed); inbox splits filtered-empty (with a
  clear-filters action) from truly-empty; wizard no longer offers a false discard
  dialog after the draft is persisted; publish toast points to WhatsApp.
- **UI-system fixes:** mission-panel's 36 ad-hoc text-[10px]/[11px] → the declared
  --text-3xs/--text-2xs tokens; theme toggle + notifications mark-all-read brought to
  the 44px touch-target convention; aurora-drift infinite loop retired (static glows —
  ISSUE-082 law: hero owns the single ambient moment); help-view spacing normalized to
  the p-4/p-6 · gap-4/gap-6 grammar. Audit false-positives recorded: `in(...)` and
  `ask-image:` classes compile to valid min()/mask-image CSS (verified in built CSS) —
  no regression there.
- **Tooling truth:** scripts/i18n-check.ts DICT_SOURCES now byte-equal to index.tsx
  (was checking a dead `help` dict and missing chatfix/mission/uifix); dead
  src/lib/help-content.ts (stale corpus, wrong "file upload landed" pins, zero
  importers) + dead src/lib/i18n/dicts/help.ts deleted; help-faq.ts remains the single
  accurate FAQ source.
- **Docs consolidation (closes RSK-6):** legacy mirror docs/issues (001–039, drifted
  30/32) moved to docs/archive/2026-11-17-backlog-mirror-001-039/ with a tombstone
  README; 21 agent-ctx work records archived to docs/archive/agent-ctx-2026-11/ (6
  byte-identical duplicates deleted); dead root PROGRESS.md (138-tests-era claims)
  archived; docs/TASKS.md verification line, constitution ADR range (D1–D35), and
  multi-instance-audit ISSUE-010 closure annotated. Tooling verified unaffected
  (verify-tracker-index / mission-reconcile read none of the moved paths).
- **Evidence:** verify exit 0 — 371 passed / 2 todo parity; i18n-check 1613=1613
  (both locales, now over the complete runtime dict set); tracker:verify PASS;
  RSK-6 closed in mission/state.json with history event; browser E2E follows this
  entry (build + agent-browser sweep AR/EN × 1440/390, incl. the new Account view and
  invite accept card).

## [ISSUE-105] — 2026-11-17 — Mission Control v2: risks, agent registry, trend telemetry, live surfaces (+ ⌘K crash fix, ADR D35)

- **Stage-0 audit first** (3 read-only Explore agents, per the spec's own law): the
  D27/D28 Mission Control was verified COMPLETE end-to-end (widget, panel, compute
  engine, reconcile, stamp law; zero broken imports, zero TODOs, typecheck clean,
  371 tests green) — verdict honest NO-GO at 60% readiness. Four spec gaps identified:
  §8 risks conflated with blockers, §9 no agent registry, §14 no trend telemetry,
  §10 no live refresh + no cross-surface discoverability.
- **Additive schema (state.json version stays 1):** `risks[]` (11-category enum,
  probability × impact scoring + production-exposure + materialized bonuses, closed
  excluded), `agents[]` (human/automation/agent/platform, first-class `unavailable`),
  `metrics[]` (one point per reconcile write-back: 4 dimensions + blockersOpen +
  parseable test tallies, cap 60). All optional arrays — pinned baseline tests pass
  unchanged. Pure `rankRisks`/`computeTrend` in compute.ts; snapshot carries
  `risks/riskSummary/agents/trend`; reconcile cross-checks risk `issue` refs and
  ISSUE-NNN inside agent assignments.
- **Factual seeds only:** RSK-1…RSK-6 (SQLite/WAL scale, missing migrations baseline,
  unproven CI mission workflow, DEMO_MODE boot-path exposure, live-webhook retry
  storms, legacy docs/issues archive — each traceable to readiness §8 + ISSUE-014/
  004/027/030, none duplicating a blocker) + AG-1…AG-5 (Product Owner human,
  mission-reconcile, vitest suite, ci-mission honestly `unavailable` — no runner,
  sandbox platform watchdog).
- **UI:** panel gains Risks section (impact-ranked, mitigation cards, exposure chips)
  after Blockers and Agents & execution section before Activity; per-dimension pure-SVG
  sparklines (≥2 points) + signed delta chips ("since last verification" — captures
  un-reconciled drift like evidence aging); widget gains desktop production-readiness
  chip + 60s refetchInterval + focus refetch; panel open-state lifted to the zustand
  store so ⌘K palette opens Mission Control (session-level `missionOpen`).
- **Pre-existing bug fixed (user mandate: "fix all bugs that prevent the app from
  working"):** ⌘K palette crashed the ENTIRE console since the D34 preset re-apply
  (6b7c06e) — the new kit `CommandDialog` dropped the `<Command>` root wrapper, and
  command-palette.tsx (built against the old API, ISSUE-059-B2) rendered
  CommandInput/List bare → cmdk `useCommandState` threw `TypeError: reading
  'subscribe'` → page-level error boundary. Reproduced on the shipped artifact,
  root-caused in the minified bundle (CommandSeparator `a6` → hoisted `ii`
  useCommandState with no store context), fixed consumer-side per the kit contract
  (palette self-hosts `<Command>` root — same pattern as source-manager's Combobox,
  which was already correct). Re-verified: palette open → Open Mission Control →
  panel → close cycles with ZERO console/page errors. Merge-marker comment added for
  the next kit refresh.
- **Hygiene:** DECISIONS.md ADR index extended D29–D35 (was stale at D28 — audit
  finding), AGENTS.md ADR ranges D1–D25→D1–D35, readiness-checklist brand typo
  (وصيل→واصل), tracker next-free-ID 106.
- **Evidence:** `bun run verify` exit 0 — 38 files / **371 passed / 2 todo** (baseline
  parity), lint 0E/20W, tsc clean; `i18n:check` 1399 AR = 1399 EN; browser E2E on the
  :3000 production artifact — AR/light desktop panel (overview + next action + 4
  dimensions + blockers + risks + agents + gates + roadmap + activity), EN + dark
  localized, mobile 390px no horizontal overflow (scrollWidth 390), screenshots
  audit/mission-105-{panel-ar,panel-en-dark,palette-open,mobile-panel}.png. Stamp
  advanced via `mission:reconcile --with-tests` (green suite) + first trend metric
  point recorded.

## [ISSUE-036] — 2026-11-17 — Production readiness gate artifact (verdict NO-GO, honest red)

- **`docs/readiness-checklist.md`** created: all 10 ISSUE-036 sections with
  evidence links or explicit red status — CI observation (unknowable in
  sandbox, no remote/gh), suite green (371), load-validate last-green +
  DEMO_MODE re-run recipe, security stack (D30/CSP/secrets), backups drill,
  runbooks, API contracts, external-blocker table (027/028/029/030/014/015/
  094 — all blocked, exact prerequisites named), ADR log D1–D34, strictness +
  container implemented-not-verified.
- **Verdict: NO-GO** — per the issue's own law ("a false go is a failure"):
  BLK-1 platform deploy hop (critical) + six external prerequisites +
  GATE-07 live-DSN drill. Every sandbox-resolvable item is green.
- **Mission state refresh** (same pass): GATE-05 unverified→pass —
  `perf:budget` measured from fresh build artifacts (shared root 159.0/190KB,
  client tree 1083.7/1150KB gzip — preset re-apply added ~50KB, within
  budget; EV-17-2/EV-21-1, MS-21 T1 done); GATE-03 note → 38 files / 371
  passed (EV-15-2 @ `24b4723`); GATE-07 note → Sentry-wired refresh.
  Pinned baseline updated: readiness 50→60 (6/10 mandatory gates).
  Stamp advanced to `bf49a8f` via `reconcile --with-tests` (green).

## [ISSUE-019] — 2026-11-16 — Sentry release tagging + CI sourcemaps + alert policy (wiring complete, drill documented)

- **Release tagging**: `SENTRY_RELEASE` (git sha) added to the server
  `Sentry.init`; `NEXT_PUBLIC_SENTRY_RELEASE` added to BOTH client
  boundaries (`error.tsx` + `global-error.tsx`) — one sha across server,
  client, and the CI upload, consistent with ISSUE-005's image sha tags.
- **CI**: "Upload Sentry source maps" step in the verify job after Build
  (`bunx @sentry/cli sourcemaps upload --release <sha> .next/static`);
  strictly additive — no `SENTRY_AUTH_TOKEN` secret → skip + exit 0
  (tokenless builds unchanged). `SENTRY_ORG`/`SENTRY_PROJECT`/
  `SENTRY_AUTH_TOKEN` documented as GitHub repo secrets in `.env.example`.
- **docs/observability/sentry.md**: wired-surface table (server init, client
  lazy init, conditional CSP gates at next.config.ts + csp.ts, lifecycle
  untouched per D33), source-map strategy, release contract, starting alert
  policy (error-rate spike w/ 7-day median, low-noise new-issue gate, p95
  on money routes, release health) + test-event/CSP drill.
- **Honesty**: no DSN in sandbox → drill + upload recorded as
  implemented-not-verified; CSP byte-identical gate verified structurally
  only. lint 0E/20W · tsc clean · ci.yml YAML OK.

## [ISSUE-034] — 2026-11-16 — Container hardening + env-gated lifecycle policy (ADR D33)

- **ADR D33**: signal/crash policy env-gated, not global — containers
  (`ENABLE_DRAIN=1` in Dockerfile) get SIGTERM/SIGINT drain (retention timer
  released, `DRAIN_GRACE_MS` grace for in-flight HTTP + SSE, `db.$disconnect`,
  exit 0) and uncaughtException/unhandledRejection → structured log + exit 1;
  dev/sandbox (and prod-without-flag) keep the OBS-4 log-only pair
  byte-for-byte. Rationale: the sandbox dev server runs a prod build but the
  watchdog pkills with SIGTERM — an unconditional drain would stall every
  watchdog restart; the flag separates "deployed container" from "sandbox".
- **Dockerfile**: `USER bun` + `/app/data` chown; `HEALTHCHECK` on the real
  `/api/health` probe (30s/5s/40s-start/3-retries); CMD's unconditional
  `prisma db push --accept-data-loss` removed — default boot is
  `exec bun server.js` only; `BOOTSTRAP_DB=1` is the explicit opt-in (loud
  WARNING, `exit 1` on failure, no `|| true`); ISSUE-014's migrate deploy
  documented as the future deploy step.
- **`src/lib/server/lifecycle.ts`** (new) owns all three modes;
  `instrumentation.ts` delegates via `installLifecycleHandlers()` (no
  duplicate listeners); `config.ts` schema-validates `BOOTSTRAP_DB`,
  `DRAIN_GRACE_MS`, `ENABLE_DRAIN` (F-21 — no direct process.env reads);
  `.env.example` documents all three; `.dockerignore` extended
  (`.auth-secret`, `agent-ctx`, `db/*.db-wal|shm`).
- **Harness evidence** (real module, files not `bun -e` — that quirk drops
  SIGTERM handlers): prod drain `SIGTERM received — draining` →
  `drain complete — exiting 0` → exit 0; crash → `exiting 1` → exit 1;
  dev parity: log-only OBS-4, exit 0, no drain logs.
- **Evidence**: `bun run verify` exit 0 (lint 0E/20W, tsc 0, 371 passed /
  2 todo); `/api/health` 200; container-level ACs honestly
  implemented-not-verified (no Docker daemon — flagged to ISSUE-036).

## [ISSUE-024] — 2026-11-16 — Performance budgets in CI (artifact-measured, Next 16 Turbopack reality)

- **Toolchain honesty**: the spec's per-route First Load JS source does not
  exist on Next 16 Turbopack (no size columns in the build table, no
  app-build-manifest.json). Gate pivoted to measuring artifacts directly;
  per-route attribution documented as an honest limitation in
  docs/perf-baseline.md.
- **Real baseline build** (dev+watchdog stopped per D18b, build alone, dev
  restarted on the fresh standalone afterwards): shared root floor 159.0 KB
  gz (rootMainFiles+polyfill), total client tree 1033.3 KB gz (45 chunks).
- **scripts/perf-budget.ts** + **perf-budgets.json**: gzip gate with ceilings
  190 KB (shared root) / 1150 KB (total client) + rationale; heaviest-chunk
  printout; exit 1 on breach/missing artifacts. Negative test on real
  artifacts: ceiling lowered → exit 1, restored → exit 0.
- **CI**: `bun run perf:budget` step in the verify job after Build;
  `perf:budget` added to package.json.
- **docs/perf-baseline.md**: method + environment contract, budget table
  with headroom rationale, lab-metrics procedure written (LCP/INP/CLS
  numbers honestly pending — none invented), image/font audit with
  ISSUE-035 handoffs, budget-move rule enforced in the breach message.
- **Evidence**: lint 0E/20W · tsc clean · green/red gate runs pasted in the
  issue · post-restart smoke: :3000 200, /api/health db up, 11 sections,
  zero console errors.

## [ISSUE-005] — 2026-11-16 — Release flow: tag-driven GHCR publishing + release changelog + bump discipline

- **release.yml** created: tag push `v*.*.*` only; Buildx build (local load,
  GHA cache) → container smoke (throwaway SQLite volume, `/api/health` 200
  within 60s, logs on failure) → GHCR push `X.Y.Z`/`X.Y`/sha → GitHub
  Release with notes generated from conventional commits (grouped
  feat/fix/perf/refactor/docs/ci/test/chore + Other) + image digest summary.
- **Root CHANGELOG.md** converted from the 3-line redirect stub into the real
  release changelog: `## [Unreleased]` seed with honest highlights (website
  redesign, radix-nova kit, security waves, CI/i18n gates) and an explicit
  Known-gaps section (ISSUE-036 gate red until external blockers; ISSUE-034
  owns Dockerfile residuals). docs/CHANGELOG.md pointer retained.
- **CONTRIBUTING.md** `## Releases & version bump`: bump package.json +
  move the CHANGELOG Unreleased entry in the release PR, merge, tag on main;
  never tag off-main; never bump in the same PR as the change.
- **Evidence**: js-yaml parse (tags, permissions, 1 job); issue self-verification
  greps green (api/health ×3, ghcr ×4); lint 0E/20W + tsc clean. No Docker
  daemon / no origin remote in sandbox → smoke+push implemented-not-verified
  until the remote lands (spec req 5: workflow activates then).

## [ISSUE-004 + ISSUE-022] — 2026-11-16 — CI hardened (branch bug fixed, e2e-smoke, artifact, pins) + i18n parity CI with real claim

- **ISSUE-004 close**: ci.yml push filter was corrupted (`branches: ain]`) — CI had never
  actually triggered on main pushes; restored to `[main]`. Added workflow-level
  `concurrency: ci-<ref>` cancel-in-progress; lockfile-keyed `actions/cache` for bun
  installs; e2e-smoke job (build → db:push+db:seed throwaway SQLite → boot standalone
  (HOSTNAME=0.0.0.0, 60s health poll) → login → 12 Phase A warm targets verbatim from
  load-validate.sh, fail on any non-2xx; AI turns excluded — no provider keys);
  `standalone-<sha>` artifact upload (7d, if-no-files-found: error) + smoke-logs on failure;
  bun pinned 1.3.14 in workflow env + `package.json` `packageManager`/`engines`.
  Session honesty: demo-login is hard-blocked in prod (F-03) — smoke logs in via the real
  `/api/auth/login` with seeded demo@wasil.ai/demo1234; demo-login 404 is asserted as
  expected behavior. Live validator = first pushed Actions run; smoke recorded
  implemented-not-verified until then.
- **ISSUE-022 re-close (ISSUE-100 invalidated the false CI claim)**: `bun run i18n:check`
  wired in package.json + dedicated step in the verify job (non-strict; ban warnings stay
  non-failing). Negative test pasted: en `tagline` removed → exit 1 naming `tagline`,
  restored, parity re-green at 1398=1398. `docs/i18n-server-messages.md` regenerated by a
  fresh sweep: 499 Arabic-literal lines / 90 backend files; drifted citations corrected
  (http.ts:202, guard.ts:75, chat-engine.ts:47-53 + notification titles 403/426/449);
  229 intentional vs 257 extract-candidates; [[LEAD]]/[[APPT]]/[[ESCALATE]] inventoried as
  untouched contracts (directives.ts:3,18-76; ai.ts:121-126).
- **Evidence**: `bun run verify` exit 0 (lint 0E/20W, tsc 0, 371 passed / 2 todo); js-yaml
  parse of ci.yml (jobs verify,test,e2e-smoke; concurrency; branches ["main"]);
  package.json JSON.parse OK; tracker index updated (004/022 → closed).

## [ISSUE-101] — 2026-11-16 — shadcn/ui full-registry adoption COMPLETE: B4 + B6 residual + B7 closing wave

- **Orchestrator pre-wave**: new `uifix` dict namespace (AR+EN symmetric,
  chat/kb/pg keys) registered centrally; i18n parity guard extended to ALL
  18 dicts (`tests/unit/i18n-parity.test.ts` — chatfix/mission/uifix were
  unguarded; suite 362→371 tests).
- **B4 — metadata disclosure** (`chat-bubble.tsx`, `source-table.tsx`,
  `source-preview-sheet.tsx`): citation chips → per-chip controlled HoverCard
  (hover + keyboard focus + touch toggle + Escape; label/full title/chunk #/
  relevance % — the demo 0.42 score renders "تطابق 42%"); source-title rows →
  HoverCard summary (icon, status, chars/chunks, updated, hint) with a 150 ms
  pointer-grace; preview sheet gains the Knowledge breadcrumb (parent as plain
  span — no duplicate `aria-current="page"`).
- **B6 — power UX residual** (`agent-detail.tsx`, `source-manager.tsx`,
  `app-shell.tsx`): playground tab → `ResizablePanelGroup` chat ↔ test-brief
  card (single Playground mount via `useIsMobile`; `forceMount` preserved;
  split persisted in `sessionStorage["wasil.pgSplit"]`); agent filter Select →
  searchable Combobox (Popover+Command, type-to-search on names); shell
  language toggle → `ButtonGroup` segmented AR|EN endonyms with
  `aria-pressed`. ContextMenu/Sidebar already landed via ISSUE-092 (D32).
- **B7 — content + feedback sweep** (solo wave): 35 longest AR+EN strings
  rewritten (−1,343 chars; keys/placeholders/pluralAr pairs/honesty law
  intact); toast coverage audited across 53 mutations + 6 manual-await files —
  zero silent user-initiated failures; 3 loading outliers normalized to
  Spinner+disabled with stable labels; TrialBanner verified as the
  system-callout surface (maintenance banner N/A — no endpoint).
- **B5 record**: sidebar kit adoption (ISSUE-092, `127d444`) now documented as
  ADR **D32** per the plan's adopt-then-ADR requirement.
- **End-of-plan census**: every installed primitive counted — in-use or
  explicitly evidenced as no-fit (toggle/drawer/pagination/slider/menubar/
  navigation-menu/aspect-ratio with reasons in the issue record).
- **Verification**: `bun run verify` → lint 0E/20W · tsc 0 · **371 passed /
  2 todo / 1 skipped**; browser (fresh owner session): citation HoverCard
  hover/focus/toggle + AR metadata verbatim, source HoverCard, breadcrumb
  trail, Combobox search→Enter→filter, ButtonGroup aria-pressed,
  keyboard resize 65→78 (clamped) + sessionStorage restore after reload;
  zero app console errors. Honest residual: pointer-drag commit not
  reproducible under the synthetic CDP harness (state machine + RTL math
  verified at source; keyboard is the a11y-guaranteed path).

## [ISSUE-104] — 2026-11-16 — Public website redesign: research-first spine, proof band, showcase, anchor nav

- **Research** (`UX-RESEARCH.md`): 2 parallel read-only audits (marketing
  surface inventory; product-fact mining) with file:line citations + a web
  competitor/convention scan (Wati / Chatbase / Botpress; 2025–26 SaaS
  landing playbooks). Facts vs assumptions strictly separated; personas
  constructed from demo seed + RBAC and labeled as such; must-not-overclaim
  matrix recorded (WhatsApp sandbox ISSUE-030, Stripe-ready ISSUE-027,
  ZATCA ISSUE-028, PDPL ISSUE-029, illustrative-testimonial disclosure,
  no fabricated traction stats).
- **Design** (`DESIGN-DECISIONS.md`): direction "Grounded Premium" — amplify
  the teal/paper brand (Stripe/Linear/Vercel/Supabase as references, not
  templates); new section spine (convention-backed journey); page-level
  ambient-motion budget codified (hero chat demo = the page's one loop;
  marquee = pausable ticker at 48s; aurora = FinalCta-only).
- **Section spine**: Hero → **ProofBand** (merged FactsBand + TrustStrip —
  kills the documented hero-adjacent redundancy; 4 StatTiles + persona
  marquee with pause control + disclosure) → Features bento v2
  (feature-ring show tiles, brand-token gradient chart, honest sample
  captions at text-xs) → HowItWorks (GlyphStep rail + mid-page conversion
  strip — the funnel-leak fix) → Solutions (real agent-templates badges,
  conversation-card bubbles) → **Showcase** (absorbs Capabilities; channel
  rows with the WhatsApp sandbox disclosure verbatim, security chips,
  Stripe-ready billing, static RTL-mirrored widget/WhatsApp/API mock with
  honest endpoint shapes) → Comparison (rhythm harmonized py-20/max-w-6xl)
  → Pricing (segmented toggle; honest annual note unconditional) → FAQ
  (Help Center secondary CTA) → FinalCta (display scale) → Footer
  (anchor columns, TILE mini-CTA).
- **Navigation**: header + footer nav are now real `<a href="#…">` anchors —
  plain clicks keep smooth scroll + explicit focus handoff (verified
  `document.activeElement.id === "pricing"` live), middle/cmd-click
  deep-links natively; scroll-spy, hide-on-scroll, progress hairline,
  height compress all preserved.
- **SEO hygiene**: app-router `robots.ts`/`sitemap.ts` honoring
  `NEXT_PUBLIC_SITE_URL` (wasil.ai fallback) — static `public/robots.txt` +
  `public/sitemap.xml` retired; crawl rules + 4 canonical URLs unchanged.
- **Shared foundation**: 13 new dict keys (AR+EN, parity-tested), StatTile /
  GlyphStep / SectionHead `align="start"` primitives in sections/shared.tsx,
  `.feature-ring` gradient-border utility (brand-token color-mix).
- **Retired**: `facts-band.tsx`, `trust-strip.tsx`, `capabilities.tsx`
  (superseded by ProofBand / Showcase).
- **Verify**: lint 0 errors / 20 warnings · typecheck 0 · tests **362 passed
  / 2 todo** · i18n parity + seo-jsonld pins green · tracker:verify PASS ·
  commit 333323a through the pre-commit hook · stamp advanced via
  `mission:reconcile --with-tests`.
- **Browser E2E** (agent-browser): AR-RTL light + EN-LTR dark × 1440/390 —
  every section captured and reviewed; FAQ accordion interaction; anchor
  click → scroll + focus handoff; 390px `scrollWidth` NO-OVERFLOW; WhatsApp
  sandbox language rendered verbatim; zero app-level console errors
  (transient RSC fallbacks during a watchdog restart window only).

## [ISSUE-103] — 2026-11-16 — Preset radix-nova adoption: shadcn apply bJMSkkrY + invariant reconciliation

- **Preset applied**: `bunx --bun shadcn@latest apply --preset bJMSkkrY --yes`
  (style `radix-nova`, stone base, IBM Plex Sans, lucide; `components.json`
  updated, `rtl: true`). First attempt timed out on the interactive confirm
  prompt — stdin hang, not network (`ui.shadcn.com` reachable; `r.shadcn.com`
  NXDOMAIN globally, irrelevant to `apply`).
- **Reconcile, not blind accept** — stock nova erased project invariants;
  all re-landed on the nova base:
  * Foundation: brand palette + `--font-wasil` chain restored
    (globals.css/layout.tsx — preset had injected latin-only IBM_Plex_Sans as
    `--font-sans`, breaking Arabic-first type); nova structural tokens kept
    (`shadcn/tailwind.css` import, `--font-heading`→`--font-wasil`,
    `--radius-3xl/4xl`); `utils.ts` cn + isValidHttpUrl restored; `cn` package
    dropped (imports normalized to `@/lib/utils`).
  * RTL law (3 parallel agents, disjoint ownership): menus — logical
    utilities + chevron mirrors (dropdown/menubar/context-menu/nav-menu/
    breadcrumb/pagination/command/tooltip); forms — logical paddings, switch
    RTL thumb travel (verified in compiled CSS order), toggle-group/
    button-group seam conventions (input-group/input-otp/field/select/toggle/
    item); overlays — `useCloseLabel` localized X (QA-04), `end-2`/`end-3`
    mirrors, `text-start` (dialog/alert-dialog/sheet/drawer/accordion/table/
    avatar/scroll-area/empty/marker/bubble).
  * API re-landing: badge success/warning/soft; alert info/warning/success +
    ISSUE-057 destructive recipe; progress `indicatorClassName` + RTL-safe
    width fill (nova translateX slides the wrong way in RTL); spinner
    localized `label` contract; SidebarInset `asChild` + `ms-*` gutter;
    select default `position="popper"` (10+ bare `<SelectContent>` callers).
  * Restored from HEAD (customized, frozen-stack): chart.tsx (recharts 2 +
    localized numerals), calendar.tsx (v9), sidebar.tsx (controlled mobile
    state + localized titles + RTL mirror), message-scroller.tsx
    (start/endLabel), resizable.tsx (v3 API). Deps pinned back:
    recharts ^2.15.4, react-day-picker ^9.8.0.
  * Critical catch: stock nova CommandDialog dropped the cmdk `<Command>`
    Root wrapper + close button — palette typing would crash; restored.
- **Verify**: lint 0 errors / 20 warnings · typecheck 0 · tests **362 passed
  / 2 todo** · tracker:verify PASS · commit a6ab9f7 through the pre-commit
  hook · stamp advanced via `mission:reconcile --with-tests`.
- **Browser E2E** (1440 + 390): landing AR-RTL light (hero chat demo, chips,
  facts band, footer), console demo login → overview (charts/progress), inbox
  Select popper RTL (trailing check edge), settings tabs/inputs/textarea,
  dark mode (brand navy + teal), EN-LTR mirror with dir="auto" Arabic content,
  390px mobile single column — zero blocking console errors.

## [ISSUE-010] — 2026-11-16 — Rate limiting unified: config-driven store selection, 36-row key registry

- **One source of truth**: `REDIS_URL` is consumed exclusively through the
  zod-validated `config` export (the direct `process.env` read in
  `ratelimit-async.ts` is gone; grep proof: 0 matches outside the schema).
  The single shared in-memory sliding window (bounded Map, MAX_BUCKETS 5000,
  opportunistic sweep) lives in `ratelimit-async.ts`; `ratelimit.ts` keeps its
  sync public signature for 20+ call sites and delegates. Sync pair
  deliberately stays in-memory even with REDIS_URL set (Redis fixed-window
  INCR needs async; documented in D31, flip is mechanical later).
- **Key registry single-source**: 36-row table (prefix | limit | identity |
  hits/window | entry) in the module docstring — every limiter prefix in the
  codebase including 4 found by grep; numbers derived from actual call sites.
- **TRUST_PROXY** degradation (F-05 clientIp "local" bucket) byte-identical.
- **Tests**: 8 new unit pins (`tests/unit/ratelimit-store.test.ts`) —
  re-export identity, config-driven selection (sync never touches Redis even
  when set), memory 429 + window recovery, Redis stub leg (`rl:` INCR, TTL
  re-arm), dead-Redis fallback + 30s breaker, sweep cap, F-05 model.
- **Verify**: lint 0 errors / 20 warnings · typecheck 0 · tests **362 passed
  / 2 todo** · live 429 proof (10 admitted → hard 429s) · `load-validate.sh`
  full pass (`A_fail=0 B_fail=0`) · Redis live leg honestly UNVERIFIED (no
  binary in sandbox — blocker + pre-deploy smoke recipe in D31).

## [ISSUE-013] — 2026-11-16 — Auth hardening: cookie-only dashboard auth, revocation on demotion, threat model

- **Bearer fallback removed (D30)**: the `Authorization: Bearer` acceptance
  branch is gone — sessions resolve exclusively from the httpOnly
  `wasil_session` cookie; the client no longer persists/sends `wasil_token`
  and self-heals legacy browsers (`localStorage.removeItem` on boot). A
  successful XSS can no longer exfiltrate a long-lived credential. The
  preview-iframe concern is covered by the same-origin gateway argument
  (relative-path fetches enforced by eslint Gate 2); cross-origin embedders
  would need CHIPS via a new ADR (recorded residual, no speculative code).
- **Demotion / ownership-transfer revocation**: lowering a member's role
  (canonical `ROLE_LEVEL`) or transferring ownership away revokes the
  affected user's sessions (`invalidateOtherSessions`), with audit events
  carrying `previousRole/demotion/sessionsRevoked`; the acting session is
  kept with recorded rationale. Pinned by 3 new integration tests.
- **2FA checklist 6/6 pass** (zero fixes needed): enable requires TOTP +
  password re-auth before persist; disable requires TOTP; secret AES-256-GCM
  "enc1:"; email reset clears `totpSecret` + all sessions and is itself
  protected (1h single-use hashed token, double-spend-proof, per-IP/email
  limits); login enforces the second factor; both toggles revoke sessions.
- **docs/security-threat-model.md** (new): trust boundaries, session
  lifecycle + revocation matrix, cookie-flag audit table (every Set-Cookie
  site), bearer decision → D30, 2FA checklist, public-surface pointer to
  ISSUE-012, honest known-residuals (incl. response bodies still carrying the
  raw token once — shape-compat, droppable in a coordinated cleanup).
- **Verify**: lint 0 errors / 20 warnings · typecheck 0 · tests **354 passed
  / 2 todo** (+5 pins: bearer-only 401 contract ×2, revocation ×3) · live
  curl proofs (bearer-only 401, forged-origin 403) · browser cookie-only
  login walk with `wasil_token` absent.

## [ISSUE-035] — 2026-11-16 — Asset hygiene: fonts self-hosted (next/font), dead TW config deleted, accordion animation restored

- **Fonts self-hosted**: the render-blocking Google Fonts `<link>` (and both
  preconnects) in `src/app/layout.tsx` is replaced by `next/font/google` —
  `IBM_Plex_Sans_Arabic` (300–700, arabic+latin) + `Inter` (400–700, latin),
  `display:swap`, CSS variables on `<html>` feeding the unchanged `--font-wasil`
  stack. Evidence: 0 `fonts.googleapis` refs in served HTML, 11 self-hosted
  woff2 assets, computed fontFamily = Plex + metric-adjusted fallbacks
  (zero-CLS). AR glyphs + RTL verified in-browser; AR/EN + light/dark pass.
- **Dead Tailwind config deleted**: `tailwind.config.ts` (stale content globs,
  never read under the TW4 CSS-first pipeline — no `@config` anywhere) removed
  along with the orphaned `tailwindcss-animate` dependency. `tw-animate-css`
  (already imported in globals.css) remains the sole animation provider.
- **Discovery fixed en route**: `animate-accordion-up/down` had no TW4 theme
  entries — the Radix accordion animation silently no-oped since the TW4 move.
  Keyframes + `--animate-accordion-*` restored in `@theme inline`; verified
  live (`getAnimations()` captures `accordion-down` on open in the in-app help
  search results).
- **Decision**: D29 (Tailwind v4 CSS-first only + next/font self-hosting).
- **Verify**: lint 0 errors / **20 warnings** (the repo's single
  `no-page-custom-font` warning eliminated: 21 → 20) · typecheck 0 · tests
  **349 passed / 2 todo** (unchanged — no test surface touched) · health 200.
  Screenshots: `audit/wave-f-*.png`.

## [ISSUE-102] — 2026-11-15 — Mission stamp exemption (audit/), /api/mission route tests, doc reconciliation

- **False drift banner fixed**: the D28 bookkeeping exemption now recognizes
  `audit/` QA evidence screenshots — the screenshot-only commit `3390ed2`
  (post-ISSUE-100 QA) no longer reports a stale verification stamp; any
  `src/`/`tests/`/config change in the stamp→HEAD range still does. Predicate
  exported pure (`isBookkeepingOnly`) and case-pinned (exempt set + rejection set).
- **Route contract pinned**: new `tests/integration/mission-route.test.ts`
  (9 tests) — 401 unauthenticated (auth gate isolated from CSRF), 200 happy path
  (full snapshot shape: 4 independent dimensions, status counts, impact-ranked
  blockers, gates, drift object, D28 release law surfaced individually AND the
  law equality re-pinned end-to-end), `Cache-Control: no-store`, 15s TTL cache
  (same `computedAt`), missing-state honest 500, stale-cache fallback 200.
- **Doc drift reconciled**: README ADR line "indexed D1–D19" → D1–D28;
  `DECISIONS.md` index table extended D20–D28 (index was 9 entries behind the
  body); `traceability-matrix.md` gains a D27/D28 postdate note; standing
  verification table refreshed below (was stuck at the ISSUE-031-era 139 tests).
- **Audit-claim root-caused**: the fresh audit's "reconcile logs `ission]`"
  observation is a capture-pipeline artifact, not a code defect — ANSI stripping
  in the tool chain over-matches bare `[m` (probe: `printf '[mission] raw\n'`
  displays as `ission] raw`; `cat -v` proves the emitted bytes are intact).
  Source verified correct (`scripts/mission-reconcile.ts`); no fix needed.
  Recorded so future audits don't re-raise the same false positive.
- Evidence: `bun run verify` exit 0 (36 files / 349 passed / 2 todo, 5.56s);
  lint 0 errors / 20 warnings (all pre-existing); `bun run tracker:verify` green;
  stamp advanced via `bun run mission:reconcile --with-tests`. ADR D27/D28
  refined, not changed. No new dependencies, no UI/schema changes.

## [ISSUE-100] — 2026-11-15 — Tracker hygiene: 36 duplicates resolved, 059 collision re-filed, false closures corrected

- **33 stale folder duplicates deleted** (30 open + 3 in-progress) — every closed twin
  reality-verified against the live tree before deletion (middleware nonce for 009,
  live DoD for 007, audit/uptime/a11y docs for 017/020/023, csp pins + embedding.md for
  025, help corpus for 026, OpenAPI yaml pair for 033, delivered point-of-record twins
  for the rest).
- **ISSUE-059 ID collision resolved**: the open full-registry adoption plan re-filed as
  ISSUE-101 (content unchanged, redirect stub in `closed/`); next free ID → 102.
- **ISSUE-046 drift fixed**: the `6b8dd37`-era record's `lastSeenAt` claims proven
  never-landed (`git log -S` → the string exists only in the record's own text); the
  accurate 2026-11-14 batch record (`07b1b07`, honest DEVIATION note included) ported
  into the closed file behind a correction section; both stale index rows collapsed
  into one accurate closed row.
- **2 false closures re-opened per tracker protocol**: 022 (checker green 1375=1375
  today, but the closed twin's "CI runs it" claim is false — no i18n step in ci.yml;
  remaining step coordinated with ISSUE-004) and 035 (fonts self-hosting never landed —
  layout.tsx still serves a googleapis CDN stylesheet, zero next/font in src/ — and
  tailwind.config.ts was resurrected by the `6b8dd37` snapshot; raw-img + form-stack
  claims verified true and kept).
- **8 index rows flipped open→closed against code reality** (007/009/017/020/023/025/
  026/033); master index re-verified line-by-line against the folders.
- **Reconcile guard hardened**: `bun run mission:reconcile` now flags ANY issue number
  spanning more than one tracker folder (previously only state-referenced ones) —
  duplication is illegal, not "pre-existing drift". Post-fix reconcile: **0 warnings**
  (was 10). Bookkeeping-only (D28 exemption); no product code touched.

## [ISSUE-099] — 2026-11-15 — Mission Control hardening: evidence freshness, release law, widget truth (D28)

- **Release law enforced (was prose-only)**: `readyForRelease` now requires all three —
  every mandatory gate passing, zero open production blockers, and a recorded human
  release approval (`approvals[]`; latest release decision wins, rejection vetoes) —
  each surfaced individually in the panel with an approval-record display.
- **Verification-stamp law (D28)**: the stamp advances only on a green
  `bun run mission:reconcile --with-tests`; `/api/mission` reports stamp→HEAD drift
  (bookkeeping-only ranges exempt by path scope) and stamp debt becomes the
  high-severity next action; reconcile evidence pin checks upgraded to lineage
  (`merge-base --is-ancestor`); explicit `import { $ } from "bun"` fixed a latent
  unimported-global bug in the `--with-tests` path.
- **Periodic reconciliation**: scheduled CI workflow (Mon/Thu + manual dispatch) runs
  reconcile + regression pass — drift can no longer depend on agent memory alone.
- **Widget truth**: shows VERIFIED progress (not raw delivery), critical-blocker chip,
  current activity (next action), `aria-expanded/haspopup/controls`, no refetch
  flicker; shared `status.ts` maps end widget/panel drift.
- **Panel**: product-overview section (status tallies + evidence health + drift
  banner), blocker status-history list, localized evidence result/environment
  (previously raw English enums in AR mode), `dir="auto"` on all user content (RTL
  law), ≥44px sheet close target, `Cache-Control: no-store`.
- **Tests**: 340 passed / 2 todo (+15 pins: release law incl. rejection veto,
  stamp drift, dependency penalty, approval/history schemas). `verify` exit 0;
  browser E2E AR/EN/dark/390px zero console errors (`audit/mission-099-*.png`).
  Release verdict stays honestly BLOCKED (5/10 gates, 4 production blockers,
  no approval recorded). Hygiene: tracker drift filed as ISSUE-100 (36 duplicates,
  ISSUE-059 ID collision, ISSUE-046 row).

## [ISSUE-098] — 2026-11-15 — Mission Control: persistent delivery state, independent verification, release gates (D27)

- **What landed**: a trustworthy, always-updated picture of the product's real
  state, integrated into the agent workflow (not conversation memory). Four
  responsibilities (D27): agents update `mission/state.json` at issue closure;
  `bun run mission:reconcile` independently re-verifies (tracker cross-check,
  git commit pins on evidence, optional `--with-tests` regression pass that
  demotes verified→implemented and fails GATE-03); state is repo-versioned and
  zod-validated at every read; the UI is a floating widget + RTL side panel in
  the console shell reading `/api/mission` (requireUser, computed server-side).
- **Progress model (4 independent dimensions, never one percentage)**: delivery
  73% · verification 82% · readiness **50%** (5/10 mandatory gates — release
  blocked by law until all pass + zero production blockers) · evidence
  confidence 77%. Status vocabulary is closed (verified/implemented/in-progress/
  blocked/not-started/unknown/n-a) — unknown never counts as passed.
- **Baseline (Stage-1 audit productized)**: 11 lifecycle areas / 31 milestones /
  7 blockers (impact-ranked: BLK-1 platform deploy hop = critical) / 11 gates.
  Next-best action computed deterministically: trigger a publish with the clean
  tree to re-test the platform hop (ISSUE-094/096).
- **Self-tested**: `tests/unit/mission-compute.test.ts` pins the status math (25
  tests) — it caught two audit miscounts during authoring; suite now **325
  passed / 2 todo**. Browser E2E: AR/EN × light/dark × 390px mobile, RTL sheet
  side, localized area/gate names, zero console errors, no horizontal overflow
  (`audit/mission-*.png`).
- **Wiring**: `next.config.ts` tracing include ships the state file into the
  standalone artifact; `issues/README.md` §Mission Control protocol + AGENTS.md
  one-liner make agents update state when work lands; reconcile flagged 10
  pre-existing tracker folder duplications (master index remains truth — cleanup
  issue to be filed separately).

## [ISSUE-097] — 2026-11-15 — AI Engineering Constitution adopted: precedence ladder, ten binding articles, automated boundary gates (D26)

- **What landed**: `docs/constitution.md` — 6-level conflict-precedence ladder
  (platform/security → user approvals → project invariants → constitution → scoped
  instructions → general preferences), the DISCOVER→…→DELIVER workflow with
  risk-based verification tiers, articles A1–A10 (Required / Prohibited /
  Enforcement / Verification, referencing existing authority files — no
  duplication), a human-approval matrix, an honest DORA measurement contract, and
  an amendment protocol. Traceability: `docs/traceability-matrix.md`.
- **Automated enforcement (instructions → controls)**: `bun run verify` (lint +
  typecheck + test, 27.8s measured) wired into `.githooks/pre-commit` via
  `git config core.hooksPath .githooks` (escape hatch + rollback in
  `.githooks/README.md`); two ESLint gates enabled at **error** level on a
  verified-clean baseline — Gate 1: `z-ai-web-dev-sdk` server-only
  (`no-restricted-imports`, allowlist `src/lib/server/**` + `tests/**`); Gate 2:
  gateway law — no `localhost/127.*/0.0.0.0/:port` URL literals in
  browser-reachable code (`no-restricted-syntax`, server contexts exempt).
  Negative test: probe file with both violations → eslint exit 1 with
  constitution-referencing messages.
- **Hygiene**: AGENTS.md gains the precedence section + verify command and loses
  its duplicated "next free ID" line (drifted to 087 vs tracker's 097 — single
  source = `issues/README.md`); DoD references the verify shortcut.
- **Evidence**: `bun run verify` exit 0 — lint 0 errors / 11 documented warnings
  (unchanged), tsc 0, vitest 34 files | 300 passed | 2 todo — identical to
  baseline; `:3000` health + root 200. Adoption commit executed through the
  pre-commit gate (live hook proof).

## [ISSUE-096] — 2026-11-14 — Publish failure 16:44 diagnosed: mid-edit source overlap; committed tree rebuilds clean

- **What happened**: the user's re-publish ran `.zscripts/build.sh` at 16:44:33 and
  the build aborted in-sandbox without an artifact (watchdog: "build ended without a
  fresh artifact"). External link kept the ISSUE-094 platform-side instant-500.
- **Root cause (reconstructed)**: the publish window overlapped the ISSUE-095 editing
  session (16:42–16:51; commit 936e92c at 16:51:09). A mid-edit tree fails `next
  build` in seconds — matching the single-db-checkpoint signature (build processes
  alive ≲30s). No OOM after 16:07 (dmesg); no leftover build dir (platform cleanup).
- **Decisive experiment**: coordinated rebuild (ISSUE-071 protocol, watchdog v5
  live) of the committed tree at 17:16 → **exit 0, 56MB tarball, 3170 entries**,
  hostname pin + packaged DB + no-WAL verified; watchdog swapped :3000 to the fresh
  artifact (`/` + `/api/health` 200).
- **Verdict**: repo-side publish chain healthy end-to-end; the 16:44 build failure
  was caused by building a mid-edit tree (since superseded by the ISSUE-095 commit);
  the external 500 remains the platform deploy hop (ISSUE-094 verdict, unchanged).
- **Guard**: publish between agent turns (clean `git status`) — a publish during
  active source editing races the tree.
- **Follow-up applied (17:24)**: ISSUE-094's deferred trace slimming —
  `outputFileTracingExcludes: { "*": ["node_modules/typescript/**"] }` in
  `next.config.ts` (zero runtime refs verified). Coordinated rebuild → tarball
  56MB → **52MB** (−20MB raw), typescript 0 entries in the tar, FC-identical
  extracted-tarball boot → Ready 126ms, all routes 200; :3000 serving the slim
  artifact. Gates: tsc 0 / eslint 0e-11w / vitest 300. Process note: the boot
  proxy must run from `next-service-dist/` (artifact root has no server.js),
  and teardown must target the test PID — a broad `pkill -f "bun server.js"`
  briefly took down :3000 (watchdog backoff self-healed in ~2 min, logged).

## [ISSUE-095] — 2026-11-14 — Inbox three-pane overflow: header under details pane + 94px chat collapse in the lg band

- **Found by measured audit** of the production artifact during the
  ISSUE-094 session: at 1280 the chat header's min-content (376–404px:
  status pill + Resume AI + Resolve + avatar) overflowed its 350px pane —
  Resolve painted 26–54px BENEATH the details pane and the contact title
  collapsed to 0px width (both languages). At 1024–1279 the forced third
  column left the chat pane **94px** wide (per-character wrapped thread and
  composer — unusable tablet-landscape). `docOverflow` stayed false because
  ancestors clip; rect measurement exposed both.
- **Root cause**: pane visibility and header content keyed to viewport
  breakpoints (lg) while the real constraint is the card's available width
  (sidebar 240 + list 320 + details 320 + paddings).
- **Fix** (commit 936e92c): details pane needs xl now (below xl the md
  sub-view pattern reaches it via the ⋯ menu, now shown at every width);
  status badge rides the title meta line; Resume AI + Resolve collapsed into
  the overflow menu at all widths (same two-click contract — both open
  confirms); takeover stays the one primary inline CTA. Header worst-case
  min-content ≈226px vs 432px available at 1024; title ≥131px at 1280.
- **Verification**: live-DOM simulation measured sw 376→350, title 0→172px
  + screenshot reviewed (AR RTL); tsc 0 / eslint 0 errors / vitest 300.
  Honest limitation: pixel check of the final artifact lands with the next
  platform publish (sandbox cannot build — AGENTS.md/D18b; manual build.sh
  killed by platform supervisor, dev sidecar OOM-killed beside the browser).

## [ISSUE-094] — 2026-11-14 — Publish link 500: full-chain RCA — every repo hop verified deploy-ready; failing hop is platform-side

- **Symptom**: `https://wasil.space-z.ai/` → instant, stable HTTP 500 (ALB
  "Failed" page) on every path; no warmup behavior. Local chain fully healthy.
- **Method**: walked every hop the repo owns, then booted the **exact
  extracted tarball** (the bytes the platform ships) under FC-identical env
  (`DATABASE_URL` → packaged db, PORT/HOSTNAME/NODE_ENV as start.sh sets):
  `✓ Ready in 109ms`, `/` `/login` `/robots.txt` all 200.
- **Verified healthy (evidence in issue file)**: local :3000 (production
  standalone) 200 · Caddy :81→:3000 200 · publish build exit 0 (56 MB tarball,
  3261 entries, tar intact) · packaged `server.js` pins `0.0.0.0` (D23 FC
  bind-killer fix present) · packaged DB integrity `ok` · start.sh fatality
  paths all satisfied · production config gate passes (D19).
- **Decisive experiment**: packaged `next-service-dist/.env` carries a
  sandbox-only `DATABASE_URL`; booted the artifact with a conflicting export —
  the export won (server created the exported path's DB + `.auth-secret`
  beside it). Phantom-DB risk ruled out empirically.
- **Verdict**: the failing hop is the platform-side upload → FC deploy/warmup →
  domain binding — outside the sandbox (no logs, no trigger). Operator handoff:
  retry Publish; if still 500, read platform deploy logs ("instant 500" =
  no healthy backend registered, not an app error).
- **Deferred with rationale**: standalone trace slimming (typescript 20 MB +
  skills 1.7 MB traced in, zero runtime references) — needs a build-verified
  change and in-sandbox builds are banned (D18b); compressed impact ~4 MB, so
  hygiene, not the blocker.

## [ISSUE-093] — 2026-11-14 — Inspiration-driven polish wave: real trend charts, compact KPI anatomy, bidi topic chips, hero first paint, inbox identity

- **Inspiration pass (user directive)**: studied real product references
  (premium AI-SaaS dashboards, Front/Airy helpdesk inboxes) via image search
  + generated Wasil-teal concept boards (`audit/inspiration/`), distilled
  concrete patterns, then browser-audited the live app before changing code.
- **Trend charts fixed (was: single dot)**: `/api/analytics/overview` zero-fills
  every Riyadh day in range — a 1-point series (fresh org, all activity today)
  collapsed `Area` charts to lone dots; now line + gradient render on honest
  zero-filled data (7 points default range).
- **StatCard anatomy fixed app-wide**: header `flex-row` was dead CSS under the
  kit's grid `CardHeader` → label + icon stacked, cards tall with dead space.
  Icon moved to the kit `CardAction` slot — one compact row on overview,
  analytics, knowledge; 390px mobile verified.
- **Analytics**: topic chips un-glued + bidi-safe (`سمر ×1` / `sell ×1` correct
  in RTL and LTR); honest KPI hints added (created-in-range; visitor + AI
  messages — verified against route.ts counts).
- **Inbox identity**: `Avatar` gained a deterministic `seed` prop; inbox rows /
  chat header / details lead card seed by conversation id — varied stable hues
  from the same curated AA palette (was: one green wall of identical "زائر"
  marks). One conversation = one color across all panes.
- **Landing hero demo alive at first paint**: script starts on line 1 (SSR
  renders the opener, crawler-visible; loop restarts to 1, never blank), the
  opener skips its entrance animation so pre-hydration paint shows it, and the
  static-bubble DOM-attribute leak ("non-boolean attribute `initial`" console
  error) was root-caused and fixed (two branches instead of dynamic Comp).
- **Honesty log**: "$US 0.00" is correct bidi of "0.00 US$" (non-issue);
  billing feature wrap already correct; dev server OOM'd twice during
  verification (environment pattern, restarted — unrelated to changes).
- Gates: tsc 0 · eslint 0 errors (11 pre-existing warnings) · vitest 300 passed ·
  i18n parity (ops.ts +2 keys, ar=en) · browser AR×EN × light×dark × desktop+390px
  on all touched surfaces: zero overflow, console clean, charts/KPIs/chips/
  avatars/hero verified visually.

## [ISSUE-092] — 2026-11-14 — Registry review & selection wave: Sidebar kit migration, ButtonGroup, Breadcrumb, ContextMenu (+ verified skips)

- **Registry review (CLI-verified, bunx runner)**: @shadcn searched
  (sidebar blocks, dashboard-01, login-01…05, 78 chart items, button-group);
  @tailark (59 hero/13 stats), @originui (unresolvable namespace), Trace
  (404 in new-york-v4) — full adopt/skip matrix with rationale filed in
  `issues/closed/092-…md`. `dashboard-01`/`login-*`/tailark/chart-* blocks
  rejected (deps + EN-only demos would break bilingual RTL / duplicate
  existing surfaces / no new data by the honesty rule).
- **Sidebar kit migration (flagship adoption)**: app shell moved from the
  hand-rolled `w-60` aside + mobile Sheet to the official
  `SidebarProvider/Sidebar(collapsible="icon")/SidebarInset` kit — desktop
  icon rail (48px) with localized tooltips, ⌘B toggle, built-in mobile Sheet
  parity, `SidebarMenuBadge` unread escalation pill + collapsed pip; kit file
  extended backward-compatibly (controlled `openMobile` pair, localized
  mobile dialog a11y, `asChild` inset, oklch token fix, mirrored trigger
  icon). Orchestrator store fix: desktop expansion (`sidebarOpen`, boots
  expanded) split from the mobile drawer (`sidebarMobileOpen`, boots closed)
  so navigation closes the drawer without collapsing the rail; expansion
  persists across navigations.
- **ButtonGroup adopted** (CLI install w/ customized-file protection): bare
  `from "cn"` CLI bug fixed + 4 physical utilities mirrored to logical s/e;
  DataTable pagination footer rewired to `ButtonGroup` (indicator chip +
  separator + 44px-mobile prev/next with kit-mirrored chevrons); **real copy
  bug fixed** — all 8 `dt.*` keys were missing app-wide (raw keys rendered in
  tables); added AR+EN. Spurious `cn@0.5.2` CLI side-effect dep removed.
- **Breadcrumb adopted**: agent-detail header `Agents / {agent}` — parent
  shares the exact store navigate call (dirty-guard/URL sync intact),
  localized aria-label override, kit chevron mirroring verified (`scale: -1 1`
  in AR).
- **ContextMenu adopted**: inbox rows right-click parity — mirrors the row's
  real actions (open only; takeover/assign/resolve live pane-side behind role
  gates — parity rule held, no invented actions); kit already logical-clean;
  verified EN+AR at cursor.
- **Evidence-based skips**: Resizable (playground is a single chat column; a
  split would fight the tabs dirty-guard for zero gain), HoverCard (chunk
  text renders fully — nothing truncated to enrich), Drawer/Toggle/
  NavigationMenu/Menubar/AspectRatio (no product fit), Trace (unavailable).
- **Registry hygiene**: dead `animated-grid-pattern.tsx` + stale dist entry
  deleted (0 importers since the ISSUE-089 motion law).
- Gates: tsc 0 · eslint 0 errors (11 pre-existing warnings) · vitest 300
  passed · i18n 1373=1373 · residue clean · browser AR×EN × light×dark ×
  desktop+390px: rail collapse/⌘B/persistence, RTL dock + mirrors, breadcrumb,
  context menu, mobile drawer per direction — zero overflow, zero console
  errors. Honest gap: ButtonGroup prev/next not click-exercised (no seeded
  surface crosses a page boundary).

## [ISSUE-091] — 2026-11-14 — Full-stack UI/UX modernization: 5-audit orchestration, every surface modernized, widget boot race fixed

- **Team-of-experts orchestration**: 5 parallel read-only audits (shell+data
  views / agents domain / inbox+chat / business views / marketing+system
  pages) → per-file worst-offender specs → 3 parallel implementation waves
  (agents, inbox+chat, business) + marketing wave + orchestrator waves
  (shell foundation, data views, widget.js, auth) with strict file
  ownership and zero overlap.
- **Shell foundation**: keyed view-enter transition; UsageCard skeleton +
  near-limit tint + real upgrade button; palette actions ungated for
  viewers + token/trigger fixes; sidebar start-edge active accent bars;
  org-switcher hierarchy inversion + monograms; mobile topbar page title;
  trial banner icon grammar + animation; bell shaped skeletons + rings.
- **Data views**: overview + analytics charts on the shadcn chart kit;
  platform tenants → shared DataTable (dead code retired); KPI ragged
  rows fixed with an honest at-risk merge; localized audit labels;
  compact empty states; analytics usage panel gated.
- **Agents domain**: playground stop/caret/copy/aria-live; wizard
  transitions + clickable steps + progress track + dirty guard; live
  widget preview in channels tab; card skeletons + status dots + search;
  Field-kit a11y migration in detail tabs; source filters/inline errors/
  retries; template tones + taglines. Honest skip: unarchive (no endpoint).
- **Inbox + chat**: preview line (markdown-stripped) + unread-adjacent UX,
  mobile header consolidation, per-message time+copy, contact email/tel/
  wa.me links, 44px inline lead form, share-page role="log" + reconnect
  strip + failed-input restore + thumbs-down note flow + light-color
  guard + stream watchdog, markdown code copy, "+N citations".
- **Business views**: appointments mobile slot + details sheet, leads
  keyboard rows + no fixed widths, contacts avatar/stat honesty, channels
  role gating + triad badge, billing enterprise band + DataTable ledger +
  renewal date, settings hash tabs + InputOTP 2FA + noValidate + live
  match indicator + cap disclosure, help highlights.
- **Marketing**: global-error dark mode + brand; comparison header fix +
  hover gate; trust-strip keyboard pause; pricing per-plan CTAs +
  honest annual toggle; hero/header choreography (hide-on-down, ref-driven
  hairline, IO spy); login elevation + mobile brand strip; legal TOC
  sectionizer; footer single-source + mini-CTA; brand passes on
  error/not-found/loading; viewportFit cover.
- **widget.js**: mirrored bubble geometry, WCAG contrast + touch pass,
  launcher unread badge (closed-panel poll), safe rich-text renderer,
  composer cap+counter+restore, localized attribution, style dedupe,
  **boot race fixed** (isConnected staleness + host sweep removes tags) —
  verified boots on landing, absent on dashboard.
- **Auth**: InputOTP 2FA, password-rule hint, keyed mode transition,
  aria-busy, user-menu skeleton.
- Gates: tsc 0 / eslint 0 / vitest 300 / i18n 1363=1363 / browser
  AR×EN×light×dark×desktop×390px zero overflow / live AI streaming + widget
  lifecycle verified.

## [ISSUE-090] — 2026-11-14 — E2E UX/UI polish: orphaned journeys wired, dead surfaces deleted, shadcn consistency sweep

- **Repo truth-finding first**: 3 parallel read-only audits (dashboard
  views / settings+shell+auth / marketing+shared+public surfaces) on top of
  a full `rg`-verified dead-code map. `tsc` was failing with ~35 errors —
  every one in an orphaned surface.
- **Deleted 17 dead files**: the 935-line `marketing/sections.tsx` monolith
  (zero importers since the ISSUE-087 split), campaigns view + its 4 API
  routes (the "send" route never transmits but records `delivered` counts —
  shipping it would fabricate engagement; re-scope before rebuild),
  `api/insights`, dead `login-client`/`help-sheet` (stale file-upload claim),
  `ui/carousel` + `ui/form` (deps never installed), `ui/toast` + `ui/toaster`
  + `hooks/use-toast` (Radix toast trio — sonner is the one toast system),
  `list-controls`/`brand-loader`/`logo-img`/`gated-button`/`chart-config`,
  `border-beam` residue, and the drifted `lib/nav-config` duplicate.
  Webhook-replay tests repaired to the renamed API (`markReplaySeen`,
  `resetReplayCacheForTests`, `REPLAY_WINDOW_SEC`).
- **Contacts journey shipped** (was fully built but unreachable): DTOs +
  `api.contacts` client + `chatfix` dict finally registered in
  `DICT_SOURCES` + View/nav (business group, BookUser)/view-host/overview
  role map; view polish: shared `SearchField`, `ErrRetry` ×2, flex+gap,
  kit focus rings.
- **⌘K command palette live** (fully built, never mounted): import fixed to
  `shell/nav-config`, `cmd.*` dict added (ar/en), `agentWizardOpen` store
  flag + consume-on-see in agents-view, palette mounted at app-shell root
  with the ⌘K hook and topbar trigger.
- **Public share page upgrades**: suggestion-chip border was a no-op
  (missing `border` class) — fixed; AI replies now render **GFM markdown**
  via the previously-dead `shared/markdown.tsx` (react-markdown +
  remark-gfm adopted; in-app `ChatBubble` uses the same renderer with onDark
  tints); **per-message timestamps** flow from thread rows AND the SSE
  `done` frame (new `createdAt` on StreamEvent) — muted clock under both
  bubbles, locale-aware; composer auto-grow; BrandMark replaces the inline
  "و" chip on the unavailable card; stray gray literals folded into
  `CHROME.hoverMuted`.
- **Consistency sweep**: `Spinner + disabled` submit loading on 7 text-only
  sites; WhatsApp connect validation reachable (live hint while typing);
  danger zone + sandbox banner → kit `Alert`; workspace form →
  `Field/FieldGroup`; webhook create/edit live hints; platform search-empty
  zero state + clear action + badge de-dup + keyboard-reachable
  demo-protection; overview KPI grid 6/5 columns (no ragged xl cell);
  8 focus-visible-ring sites; bell unread count in the aria-label;
  `/login` in-place language switcher; PageHeader wraps instead of
  truncating; `globals.css` dead utilities removed; legal body promoted to
  the primary reading surface + "Last updated" line; `/help` metadata;
  audit-tab cell/header alignment; service-tag removal → X icon button;
  hero chat mock nested `role` conflict resolved.
- **Environment drift repaired (non-destructive)**: `db:push` was blocked —
  `Invite.tokenHash`/`tokenPrefix` backfilled (2 REVOKED rows; tokens
  unusable either way), 4 duplicate `(orgId, phone)` Contact rows merged
  into their oldest row (conversations/leads/appointments re-pointed).
  Every login 500 (`Session.userAgent` missing) is gone.
- **Rejected with rationale**: `next/font` migration (parity needs its own
  verified round), cookie-sync in error boundaries (hydration mismatch on
  SSR-thrown errors), `EmptyState` inside data-table cells (component owns
  a card wrapper; in-table pattern is coherent).
- Gates: `tsc` **0 errors** (was ~35) / `eslint` **0 errors** (11
  pre-existing tooling warnings) / vitest **300 passed** (incl. the repaired
  webhook-replay suite) / `rg` residue sweep clean / browser
  (agent-browser) AR+EN × light+dark × desktop+390px: landing, login,
  overview, Contacts, agents, ⌘K palette (navigate + wizard action), share
  page live AI reply (markdown list + link + timestamps + CSAT) — zero
  horizontal overflow, zero console errors. Not click-exercised: contacts
  sheet detail/pagination, rate/2FA flows.

## [ISSUE-089] — 2026-11-14 — Repo cleanup: oversized-file splits + homepage motion-law & premium pass

- **Repo cleanup (ISSUE-087 protocol, 2 workstreams)**: the remaining 8
  oversized files (684–918 lines) split into 44 focused modules with
  verbatim extractions and facade re-exports so every import site compiles
  unchanged — `chat-client.tsx` → route-local session/icons/header/messages/
  composer files; `leads-view` → shared/table/details-sheet/add-dialog;
  `app-shell` → `shell/` (nav-config/view-host/notifications-bell/user-menu/
  org-switcher/sidebar-nav/usage-card/trial-banner); `auth-panel` → `auth/`
  (url-params/feedback/demo-panel/auth-fields/create-org-panel);
  `ingest.ts` → fetch-guard/html-text/page-fetch/crawler + facade;
  `chat-engine.ts` → sse/directives/custom-actions/chat-locks/
  whatsapp-thread + facade; `source-manager` → add-dialog/preview-sheet/
  table; `agent-wizard` → shared + 6 step files. Security invariants
  (SEC-1 header stripping, IPv4-mapped recursion, escalation markers,
  FN-4 contracts, query keys, mutex Map ownership) copied verbatim;
  `AGENTS.md` DIRECTIVE_TOKEN_RE pin repointed; dead `termsPreview`
  deleted. Largest non-vendored file now ~603 lines.
- **Motion law (high-severity audit finding)**: the hero ran ~6 concurrent
  infinite animations — converged to ONE ambient moment (the scripted chat
  demo): static `.grid-pattern` replaces `AnimatedGridPattern` (component +
  registry catalog entry + dist JSON removed), `.gradient-pan` → static
  `.gradient-text`, ping/pulse dots solid, floating badges one-shot
  entrances.
- **Conversion & consistency pass**: hero pills de-duplicated against the
  FactsBand (new `trustTrial` maps to the real TRIAL plan); all primary
  CTAs unified to `rounded-full` (header h-8 / pricing h-11 / hero,
  comparison, final h-12); comparison gains a trailing CTA pair; mobile
  Sheet gains a Sign-in path; pricing numerals → `text-4xl`; Capabilities
  gets its missing h2 (eyebrow/title/sub, both locales); TrustStrip h2
  aligned to the section scale and quotes moved into the dict module as a
  typed `TRUST_QUOTES` export with 3 more illustrative personas (6 total);
  HowItWorks rail magic number → documented `--rail-top: 46px` derivation;
  Solutions scenario copy now visible to screen readers (no aria-hidden);
  FAQ trigger → `text-sm`; `card-hover` removed from static landing tiles;
  footer gains a real contact row (sales@wasil.ai — same mailbox as the
  pricing enterprise line; CR/VAT deliberately not fabricated).
- Gates: tsc 0 / lint 0e (7 pre-existing warnings) / 289 tests; browser
  AR/EN × light/dark × 1440 + 390px — zero console errors, zero horizontal
  overflow, `/login?mode=signup` golden path renders the split auth panel,
  RTL direction + bidi verified, chat demo loop observed as the single
  ambient moment.

## [ISSUE-088] — 2026-11-14 — Homepage premium pass: scroll-reactive header + section polish

- **Scroll-reactive header**: one passive rAF-throttled listener drives (a)
  glass intensification (`shadow-lg shadow-foreground/5`) once scrolled, (b)
  a reading-progress hairline riding the header's bottom border —
  `scaleX` with `origin-left rtl:origin-right` so it grows from the reading
  start in both directions, and (c) scroll-spy: the section under a 35%-viewport
  reading line gets `text-foreground` + a 2px primary underline +
  `aria-current="location"` on desktop, a tinted row in the mobile Sheet.
  SSR-neutral initial state; header height unchanged (anchor offsets stable).
- **Trust strip**: persona row rebuilt with an initials `Avatar` fallback
  (shadcn avatar; first letters of the first two words — Arabic and Latin)
  and stacked name/role hierarchy; no fabricated photos, honesty note stands.
- **Comparison** rows get a hover tint; **popular plan** card gains a
  `from-primary/[0.07]` vertical wash on top of the existing ring/badge.
- No new dependencies; BorderBeam stays banned (082); hero keeps its single
  spotlight moment (one motion moment per screen).
- Gates: tsc 0 / lint 0e / 289 tests; browser AR/EN × light/dark × 1440px +
  390px — scroll-spy + hairline direction verified both ways, avatar
  initials render, no overflow, no console errors.

## [ISSUE-087] — 2026-11-14 — Repo hygiene: split the four oversized view/section files

- **settings-view.tsx 1979 → 58-line shell + 6 tab files** (workspace/team/
  data/integrations/audit/security; constants co-located with their only
  consumer; `key={activeOrg?.id}` reset + settings-dirty coupling intact;
  integrations tab gating unchanged).
- **agent-detail.tsx 1928 → 411-line container + 5 tab files + pure
  `custom-actions.ts`** (121 lines of draft/validate/wire logic, no React);
  dropped the vestigial local `CustomAction`/`WidgetConfigEx`/`AgentActionsEx`
  aliases in favor of `@/lib/types` after verifying they were superseded;
  dirty-tab guard + GatedButton stay in the container.
- **inbox-view.tsx 1199 → 408-line orchestrator + 5 presentational files**
  (list/chat/details panes + lead-create-inline + shared helpers); ALL state,
  queries, mutations and the consume-once deep-link logic stay in the
  orchestrator; `MessageScrollerProvider key` + query-key namespacing intact.
- **marketing/sections.tsx 935 → deleted**; `marketing/sections/` now holds
  one file per landing section (facts-band, trust-strip, features,
  how-it-works, solutions, comparison, capabilities, pricing, faq,
  final-cta, site-footer) + `shared.tsx` (scrollToSection, TILE_SURFACE,
  Reveal, SectionHead, IconTile). Importers (landing, site-header) updated.
- Pure verbatim extraction (sed line-range copies diffed against originals);
  zero-prop app-shell contracts untouched; no barrels; one-way layering;
  largest repo file now 763 lines.
- Gates: tsc 0 (after every split) / lint 0e / 289 tests; browser smoke
  AR/EN × light/dark × mobile.

## [ISSUE-086] — 2026-11-14 — Landing demo widget self-heals on an unseeded DB

- **Found live**: `POST /api/widget/public-demo/session` 404 — on a DB that
  was never seeded (fresh sandbox env / first production boot; neither
  serve-production.sh nor the publish flow seeds), the landing demo widget
  answered a CORRECT embed code with the misleading "رقم الوكيل غير صحيح"
  boot error. The logged-in demo flow already self-healed via
  `ensureDemoData()`; the visitor-facing flow did not.
- **Fix**: `findAgentForWidget(publicId)` in `demo.ts` — heals ONLY the
  known demo id and ONLY when its agent row is missing entirely (an
  existing paused/draft demo agent stays an operator state); non-demo
  publicIds never trigger seeding. Wired into the session + config widget
  routes; route error semantics/CORS/rate limits unchanged.
- Gates: tsc 0 · lint 0 errors · **289/289 tests** (new
  `widget-demo-self-heal.test.ts`: fast path, no-seed for foreign ids,
  delete→heal→ACTIVE restore) · browser :3000: session/config 200, panel
  boots with greeting, visitor question → grounded streamed answer with
  citations.

## [ISSUE-046 items 2/4/5] — 2026-11-14 — Session management, in-app legal footer, inbox fan-out fix

- **Signed-in devices (item 2)**: `GET /api/auth/sessions` + `DELETE
  /api/auth/sessions/[id]` (requireUser, per-user limits, owner-scoped 404,
  current-session revoke via `destroySession()`, `AUTH_SESSION_REVOKE`
  audit). Additive `Session.userAgent` captured at session creation →
  device hint. Settings → Security: full-width devices card (confirm
  dialog, toast, skeleton/error states, AR/EN parity). tokenHash never
  leaves the server; deviation documented (no "last-seen" — hot-path write
  rejected).
- **In-app legal links (item 4)**: compact privacy/terms row pinned to the
  sidebar foot (`mt-auto`, desktop aside + mobile Sheet), reusing existing
  landing dict keys — zero new strings.
- **Inbox fan-out (item 5)**: `conversationId` scoping param on
  leads/appointments GET routes; inbox details-pane hooks fetch
  server-scoped pages instead of two full org lists per selection.
- Gates: tsc 0 · lint 0 errors · **289/289 tests** (new
  `session-management.test.ts` ×6 + `inbox-scoped-lookup.test.ts` ×5) ·
  curl matrix (revoke victim/survivor/gone/unknown; scoped+unscoped) ·
  browser AR/EN × light/dark × 390px: card render + revoke flow, footer in
  aside + Sheet, scoped fetches + refetch-on-switch, no horizontal
  overflow · impeccable detect `[]`.

## [ISSUE-085] — 2026-11-13 — First external premium-registry adoption (user directive)

- **Adopted Magic UI `ShimmerButton` (MIT) → FinalCta** after the full
  inspect-before-installing protocol (registry JSON audited: hardcoded
  colors, non-stock keyframes, corrupted class, no reduced-motion upstream).
  Vendored + adapted: token colors (`primary`/`primary-foreground`
  color-mix glints, both themes), hover-gated sweep (motion law —
  `aurora-drift` stays the surface's single authored moment), kit grammar
  (focus ring, disabled, aria-hidden decor), upstream corruption repaired.
- **Tailwind 4 finding recorded**: variant forms (`group-hover:animate-*`)
  compile only from `--animate-*` @theme tokens — plain `@utility`/`@layer`
  classes don't take variants; keyframes registered accordingly + two
  reduced-motion belts (attribute guard + global blanket).
- Rejected with reasons (reported, not bypassed): NumberTicker/AnimatedNumber
  (ISSUE-078/081 honesty policy), AvatarStack (no fabricated people +
  motion budget), logo cloud (WASIL 2.0), BorderBeam family (ISSUE-082),
  Tremor (new dep for one effect), Aceternity Spotlight (low ROI),
  Origin UI/Kibo/diceUI (no landing fit).
- Internal registry (D25): `wasil-shimmer-button.json` added — 3 catalog
  items now ship through `registry/dist/`.
- Gates: tsc 0 · lint 0 errors · 275/275 tests · browser sweep AR/EN ×
  light/dark + 390px mobile (overflowX 0) + focus ring + click→auth +
  zoom-verified sweep machinery + detector clean on new code.

## [ISSUE-084] — 2026-11-13 — Mission section 7: final A–E report

- `docs/shadcn-mission-report.md` — the mission's closing deliverable
  (ISSUE-072 → 083): A system & rules now governing UI work · B sourcing
  decisions table with per-candidate evidence (zero deps added) · C delivered
  work timeline · D quality-gate evidence (all real executions) · E open
  risks (Safari unverified, public link pending authorized publish, registry
  catalog size, paywalled re-audit triggers, RTL-by-convention-not-CI).
- The A–E letter-mapping is declared inside the report (the mission text's
  exact mapping is out of session context; the five sections cover every
  contracted item).

## [ISSUE-083] — 2026-11-13 — Mission section 6: AGENTS.md consolidation + internal registry eval (D25)

- **AGENTS.md**: sandbox law rewritten to today's contract (dev server on :3000,
  build banned in-sandbox, publish = platform-only); registry-block adoption
  protocol + motion law from turns 078–082 consolidated; UI gates updated
  (browser E2E + impeccable detector); stale issue counter fixed (077 → next).
- **Internal registry evaluated with real CLI experiments**: path-only items
  resolve against consumer cwd and *silently* no-op (trap documented); inline-
  content items are portable offline (verified end-to-end: files land, cn util
  + framer-motion auto-install). **D25 adopted** (refines D24 — no registry
  *project*): minimal generator `registry/build.ts` → `registry/dist/*.json`
  from live sources (drift impossible by construction); catalog = the two
  vendored blocks (`wasil-marquee`, `wasil-animated-grid-pattern`);
  `bun run registry:build`; consume anywhere with the stock CLI.
- Verified: generator idempotent · throwaway-project consume test 2/2 ·
  tsc 0 · lint 0 errors, 7 warnings (2 new = same no-console class
  scripts/seed.ts carries; repo convention) · 275/275 tests.

## [ISSUE-082] — 2026-11-13 — Remove BorderBeam artifact everywhere (user-reported)

User screenshot showed the @magicui border-beam rendering as a raw ~60px
gradient square traveling around the card border (hero chat mock + pricing
popular card) instead of the intended 1px ring — the vendored mask
(`[mask:…] + [mask-composite:intersect] + [mask-clip:…]` arbitrary
properties) degrades to "no clip" when composite/clip loses the generated-
CSS order race against the `mask` shorthand reset. Removed everywhere per
the user's call, not repaired:

- Deleted `src/components/ui/border-beam.tsx`; dropped both usages +
  imports (hero-chat, pricing popular).
- Emphasis unchanged where it matters: popular plan keeps ring-2/shadow/
  badge; hero keeps its spotlight as the page's single authored moment
  (craft floor: one moment, not scattered effects).
- Net −1 component, −2 imports, 0 deps, 0 copy changes.
- Verified: tsc 0 · lint 0 errors (5 pre-existing) · 275/275 tests ·
  rg-clean imports · browser AR dark (worst case) hero + pricing clean,
  EN light desktop, 390px mobile no-overflow, FAQ interaction, impeccable
  detector `[]` on touched files.

## [ISSUE-081] — 2026-11-13 — Landing turn 2: FactsBand → KPI-card band

Section-by-section recreation continues (hero done in 079/080). The FactsBand
— first section after the hero, plainest surface on the page — is now a proper
proof band:

- Flat icon+text pairs with hairline dividers → four KPI cards on the
  established tile grammar (`TILE_SURFACE` + `card-hover` + IconChip), the
  registry stats-band pattern re-derived custom (premium registries remain
  paywalled, ISSUE-080).
- Band `bg-card/50` → `bg-muted/40` so the cards float; cell dividers removed.
- `truncate` removed from values/labels — Arabic labels could clip (content
  loss); they wrap now.
- **Mobile fix caught by verification**: first version overflowed 390px by
  13px ("عربي/إنجليزي" can't fit a horizontal row in a ~170px card) → cards
  stack vertically on phones, horizontal from `sm:` — re-verified
  NO-OVERFLOW + desktop unchanged.
- Zero copy/deps changes; values stay textual (no fabricated numerics).
- Verified: typecheck 0 · lint 0 errors (5 pre-existing) · 275/275 tests ·
  browser EN light desktop + AR light + AR dark + 390px mobile.

## [ISSUE-080] — 2026-11-13 — Premium registry pick + hero v2 (spotlight, live badge, glass pills)

User: "search and pick best registry ... for premium upgrade" + "the hero
section not as expected — include it in this turn". Registry sweep with the
CLI (v5 syntax `search <ns> -q` — the CLI updated since 078), sources
inspected before adopting:

- **Paywalled (cannot adopt, reported not bypassed)**: @reui (hero-1..16,
  cta/faq/review/stats — license key → 401) and @shadcnblocks (3821 blocks —
  API key required). If a license is ever bought, these are first candidates.
- **@bundui**: hero-01 free but below our current hero; the rich heroes are
  PRO and use Unsplash people (violates the no-fabrication rule anyway).
- **@smoothui header-5**: right idea (spotlight beam) but dark-locked
  `bg-zinc-950`, violet rgba, new `motion` dep → **concept adopted, code
  rejected**.
- **@cult-ui**: shader heroes need `@paper-design/shaders-react` (heavy WebGL
  dep) → rejected. **@aceternity**: re-rejected (hardcoded EN, own language).
- **Decision**: premium blocks are paywalled; free ones break WASIL
  constraints (theme/brand/deps/RTL) → keep the vendored @magicui base and
  re-derive the premium patterns as custom code — zero new dependencies,
  semantic tokens only.

Hero v2 (copy/behavior untouched):
- **Spotlight beam**: top-center conic gradient (color-mix on `--primary`),
  masked fade, framer-motion entrance; reduced-motion → static 55% opacity;
  centered = direction-free in RTL.
- **Badge → live-status pill**: pulsing success dot (`animate-ping`, covered
  by the global reduced-motion blanket) replaces the static Sparkles.
- **Trust list → glass pills** (`rounded-full border bg-card/60 backdrop-blur`).
- **CTAs → pill-shaped** (`rounded-full`), primary keeps lift + brand shadow.
- EN headline `tracking-tight` (Arabic untouched); hairline gradient divider
  hands off to the TrustStrip.
- Verified: typecheck 0 · lint 0 errors (5 pre-existing) · 275/275 tests ·
  browser AR-RTL dark + AR-RTL light + EN dark + EN light + 390px mobile
  (no horizontal overflow, console clean). Sandbox emoji-font gap for 🇸🇦 in
  the badge is a known non-regression (real browsers render the flag).

## [ISSUE-079] — 2026-11-13 — Hero recreation: gradient accent + CTA hierarchy + chat-mock depth

First turn of the section-by-section landing recreation (user: "take ur time
to recreat it in the best way start with hero"). Copy/behavior untouched —
visual hierarchy and depth only:

- **Headline accent**: flat `text-primary` → `.gradient-pan` — theme-adaptive
  teal gradient (color-mix sheen), slow background-position pan; paint-only so
  Arabic glyph shaping is untouched; direction-free in RTL; in the named
  reduced-motion kill-switch list.
- **Badge**: + Sparkles icon + ring. **CTAs**: primary gains brand shadow +
  hover lift; outline secondary becomes glass chip (`bg-card/60
  backdrop-blur-sm`) with MessageCircle icon (mirrors the widget it opens).
- **Chat mock**: ambient glow + two offset card echoes (rotate-±1 mirrored
  via `rtl:`, painted in DOM order — no z-index); status dot pulse; beam 70→60.
- **Verified**: typecheck 0 · lint 0 errors (5 pre-existing) · 275/275 tests ·
  browser AR-RTL / EN light / EN dark / 390px mobile-dark screenshots.
  Reduced-motion emulation still unavailable in-sandbox (code-verified only).

## [ISSUE-078] — 2026-11-13 — shadcn registry landing upgrade: vetted @magicui blocks

Landing registry batch of the shadcn UI mission (user: "search for the best
registries to use with best blocks"). Search done with the real CLI
(`bunx shadcn search/view` — no MCP configured in-sandbox), sources inspected
BEFORE vendoring, decision per the mission's hierarchy (existing → official →
trusted registry → custom):

- **Adopted (@magicui, vendored into `src/components/ui/` — ZERO new
  dependencies; imports from the already-installed `framer-motion` instead of
  the registry's `motion/react`)**:
  - `animated-grid-pattern` → hero background replaces the static
    `.grid-pattern` (same 44px cell + radial mask; brand-teal squares at 0.35
    opacity; reduced-motion renders grid lines only).
  - `border-beam` → light traces the hero chat mock card border and the
    pricing "popular" card (brand `--primary` → `--accent` gradient;
    decorative → renders null under reduced-motion).
  - `marquee` → TrustStrip quotes became an infinite ticker: pauseOnHover,
    edge-fade mask, `reverse` in RTL (scrolls in the reading direction),
    repeat copies `aria-hidden`; reduced-motion falls back to the static
    grid (CSS kill-switch + React gate, independent layers).
- **Rejected on evidence**: `number-ticker` (FactsBand values are textual —
  count-up would require fabricated numerics; registry source also contains a
  syntax error `otionValue` a blind `add` would ship); `blur-fade` (existing
  `Reveal` covers section reveals — no value); @aceternity landing/hero pages
  (hardcoded EN copy + own design language — breaks RTL/bilingual/brand, and
  the mission is optimization, not rebuild). Registry `view` output for
  border-beam/number-ticker was corrupted — files transcribed from inspected
  upstream sources with fixes ("inspect before installing" paid off twice).
- **Bookkeeping**: prior round's landing pass had a CHANGELOG entry (077) but
  no issue file — `issues/closed/077-landing-tile-grammar-focus.md`
  reconstructed; index + next-free-ID pointer fixed (076 → 079).
- **Verification (all executed)**: typecheck exit 0 · lint 0 errors (5
  pre-existing) · browser E2E AR-RTL hero (animated grid + beam), trust
  ticker mid-scroll RTL with fade (4 repeat wrappers / 12 quote copies in
  DOM), pricing beam (softened after review), EN hero, 390px mobile hero.
  Unverified in-browser: `prefers-reduced-motion` emulation unavailable in the
  sandbox browser — reduced-motion paths are code-verified (React gate + CSS
  media query), not screenshot-verified.

## [ISSUE-023] — 2026-11-13 — Accessibility audit: all surfaces axe-clean + 4 fixes — CLOSED

First systematic a11y pass (axe-core 4.11.1, WCAG 2.0/2.1 A+AA) across every
public and dashboard surface, in both themes, plus full keyboard walkthroughs.
Evidence + method: `docs/a11y-audit.md`. Issue moved to `closed/` — the three
remaining items landed in this round:

- **Dark-mode axe scans (NEW)**: `localStorage.theme=dark` pre-hydration, then
  the same WCAG 2.x A/AA pass on every theme-aware surface — `/`, `/login` and
  all 10 dashboard views: **0 critical/serious across 12 dark surfaces**
  (24–30 passes each). `/help` + `/legal/*` are standalone server pages
  without the ThemeProvider (always light — already clean); `/chat/*` is
  fixed-light by design (D21-3).
- **Full keyboard walkthroughs (NEW, Playwright keyboard-only, AR-RTL)** —
  every stop recorded the focused element + focus visibility:
  1. sign-in: `#auth-email` autoFocus → Tab order email → password →
     show/hide → submit (recorded from live stops, not assumed); Enter
     submits; dashboard reached.
  2. 2FA challenge: armed via the real API (setup → computed RFC-6238 TOTP →
     enable 200), fresh keyboard-only login → `#auth-2fa` autoFocus → code
     typed → Enter → dashboard; then disabled via the API (state restored).
  3. inbox triage: conversation rows are real `<button>`s (Tab-reachable;
     status-dot `span[role=img]` discriminates them from sidebar nav);
     Enter opens; Takeover ("تسليم لي") → reply via Enter-in-composer (draft
     cleared + message in thread) → Resolve ("تم الحل") → AlertDialog confirm
     focused + Enter → resolved banner. No traps; every stop ring-visible.
  4. chat send on `/chat/public-demo`: composer `#wasil-composer` typed +
     Enter → visitor turn rendered, AI reply streamed end-to-end.
- **ISSUE-007 DoD a11y bullet (NEW)**: axe bullet added to 007's Technical
  Requirements — its owner bakes it into `docs/definition-of-done.md` when
  created (007 still open; coordinated edit per 023's AC).

Light-mode scan results and the 4 fixes from the previous round (login
contrast, overview pie names, settings dl structure, channels focusable
snippet) are unchanged below.

- **Method**: sandbox `@axe-core/cli` needs a Chrome binary it can't find; the
  same engine runs via Playwright + the project's `node_modules/axe-core`
  injected inline (CSP allows `'unsafe-inline'`); authenticated scans log in as
  the seeded workspace admin through the real form.
- **Fix 1 — `/login` contrast (serious)**: brand-aside badge
  `text-primary-foreground/80` measured 4.26:1 (oklab alpha mixing) → `/90`
  (~4.9:1). Only `/80` failed; verified empirically, not by hand-math.
- **Fix 2 — overview `svg-img-alt` (serious ×2)**: Recharts Pie sectors are
  `role="img"` with no name. An `aria-hidden` wrapper was tried and REVERTED —
  Recharts 2.15 `accessibilityLayer` keeps the chart keyboard-operable, which
  then tripped `aria-hidden-focus`. Final: `Cell aria-label={label}` (named,
  keyboard-navigable chart; legend still carries values).
- **Fix 3 — settings `definition-list` (serious)**: `Separator` renders
  `role="none"` — illegal `<dl>` child → CSS `border-t` on the row divs
  (documented exception to the Separator styling law; HTML validity wins).
- **Fix 4 — channels `scrollable-region-focusable` (serious)**: embed-snippet
  `<pre>` gained `tabIndex={0}` + focus ring + dict label `ch.snippetAria`
  (ar + en).
- **Verified clean**: landing, /help, /login, /legal/privacy,
  /chat/public-demo, overview, inbox, agents, knowledge, leads, appointments,
  analytics, billing, channels — 0 critical/serious each.
- **Keyboard (agent-browser)**: skip link first in tab order and functional
  (Enter → `MAIN #main`); anchor nav moves focus to the target section; login
  form fully reachable (autoFocus email → password → show/hide → submit →
  toggle). Icon-button sweep: 41/41 named (3 false positives explained in the
  audit doc).
- **Gates**: lint 0 errors (5 pre-existing warnings) · typecheck exit 0 ·
  vitest 275/275 (29 files).
- **Verification (all executed)**: lint 0 errors (5 pre-existing) · typecheck
  0 · vitest 275/275 (29 files) · coordinated build exit 0 ×2 (first attempt
  included the wrong aria-hidden fix, caught by the post-build re-scan —
  evidence the build-then-scan gate works) → artifact swap → final E2E: 390px
  no-overflow, AR-RTL dir, EN switch, dark class, dl children legal, pre
  focusable+labeled, 2/2 pie sectors named — 7/7 PASS.

## [ISSUE-077] — 2026-11-13 — Landing engineering pass: tile-grammar dedupe + kit badge + focus management

Landing-first batch of the shadcn UI mission (user: "start from landing page"),
audit-then-edit per the mission's discovery rules:

- **Tile surface dedupe**: `card-hover h-full rounded-2xl border bg-card` was
  duplicated verbatim across 9 call sites (trust figures, bento features,
  how-it-works, solutions, capabilities ×2, pricing) → single `TILE_SURFACE`
  const; callers keep their own flex-col / padding / gradient. Honors
  ISSUE-075's documented decision to keep `article`/`figure` semantics (not
  the `Card` primitive, whose `rounded-xl py-6 shadow-sm gap-6` defaults would
  need more override classes than the raw element saves).
- **Pricing "popular" badge**: hand-rolled `span` with primary tokens → kit
  `Badge` (default variant + `rounded-full`) — pixel-identical.
- **Focus management (a11y)**: anchor navigation (header buttons, mobile Sheet
  links, footer links) called only `scrollIntoView` — keyboard/SR focus stayed
  on the trigger after the prevented-default scroll. `scrollToSection` now
  moves focus to the target (`focus({preventScroll:true})`) and the six
  section targets gained `tabIndex={-1}` + `focus-visible:outline-none`
  (same pattern as the `#main` skip-link target).
- **Verification (all executed)**: lint 0 errors (5 pre-existing) · typecheck
  0 · vitest 275/275 · coordinated `bun run build` exit 0 (2 pre-existing
  cosmetic Turbopack Edge-Runtime warnings from `src/instrumentation.ts`
  process handlers — runtime guard already correct, documented not-fixed) →
  watchdog artifact swap → production artifact browser E2E: AR-RTL render,
  nav-to-pricing focus lands on `#pricing` (`activeElement.id` verified),
  badge visual parity, zero console errors.
- **Not done / next**: Comparison grid keeps its stacked-card mobile pattern
  (real `Table` would regress the responsive design); instrumentation Edge
  warnings left as warnings (silencing risks the Node side).

## [ISSUE-076] — 2026-11-13 — Agent wizard adopts the Field grammar (D24 batch 2)

Continuation of the shadcn UI mission's form phase, after the leads pilot
(ISSUE-072), auth (ISSUE-073) and settings-security (ISSUE-074) migrations:

- **`agent-wizard.tsx`**: all 13 label-control stacks → `Field`/`FieldLabel`
  (step 0 business fields, step 3 persona fields, knowledge-step text/url/faq
  tabs); hints → `FieldDescription` with `text-xs` (pixel parity — kit default
  is text-sm); tone `SelectTrigger` gains `id="wz-tone"` paired with the
  FieldLabel `htmlFor` (was aria-label-only); language and response-length
  RadioGroups gain `aria-label` (previously visual-only group labels — real
  a11y gain). Radio-card `Label` wrappers, the step-level error banner and the
  knowledge form-level alert stay by design (the wizard has no per-field error
  model — `aria-describedby` wiring preserved verbatim).
- **Verification (all executed)**: typecheck 0 · lint 0 errors (5 pre-existing)
  · vitest 275/275 · coordinated `bun run build` → watchdog artifact swap (~7s,
  health 200) → browser E2E on the fresh artifact: AR-RTL wizard walk
  business→purpose→knowledge→persona→preview→Finish→agent-detail, step
  validation alert, EN/LTR, dark mode, 390px mobile (no h-overflow), zero
  console/page errors.

## [ISSUE-075] — 2026-11-13 — Landing shadcn primitives + publish chain live + demo seed fix

Three-part round (audit-first per the shadcn mission, then minimal diffs):

- **Landing primitives**: raw `<hr>` and a `border-t` footer divider → kit
  `Separator` (pixel-identical); SectionHead's hand-rolled eyebrow chip →
  `Badge` with a new canonical **`soft` variant** (`bg-primary/10
  text-primary`); redundant `size-4` dropped from ArrowRight inside `Button`
  (the kit auto-sizes svg icons). Deliberate non-changes documented: the 7
  marketing cards keep article/figure semantics + D20 scale; Comparison stays
  a responsive grid; HeroChat stays a decorative `role="img"` motion mock.
- **Publish chain verified END-TO-END (pub-3)**: no standalone artifact existed
  → :3000 fell back to 2GB dev → flapping. Ran the v5.0 coordination live —
  first successful production build, watchdog swapped :3000 to the artifact:
  prod RSS **213MB** (was ~2000MB), zero restarts since, gateway :81 200.
- **Demo seed self-collision fixed (pub-4)**: the leads seed blind-created
  contacts the conversation seed already made (same orgId+phone) → P2002
  aborted mid-run and the concurrent-seed recovery reported success on a
  truncated dataset (0 leads / 0 appointments); the public-demo agent was
  MISSING so the landing "Try the agent" widget 404'd. Fixed the loop to
  reuse contacts, healed the DB (leads 0→5, appointments 0→4), verified the
  widget end-to-end: config 200 + session/message SSE stream with RAG
  sources from the seeded shipping FAQ.
- **Verification:** tsc 0 · lint 0 errors · 275/275 tests ×2 · agent-browser
  landing E2E (AR-RTL, EN, dark, FAQ, pricing CTA → /login, 390px, zero
  console errors).

## [ISSUE-074] — 2026-11-13 — Settings security cluster → Field grammar (D24 pass #2)

Second opportunistic Field pass (ISSUE-073 pattern), continuing toward the
D24 "existing forms migrate opportunistically" end-state:

- **Password change**: 3 label stacks → Field grammar; error routing added —
  short → new-password FieldError, mismatch → confirm FieldError, server
  errors stay form-wide (`sec-pw-*-error` describedby ids).
- **2FA enable/disable dialogs**: code + re-auth password fields → Field
  grammar; secret readout row stays a plain block (not a form control).
- **Hand-rolled destructive callouts retired**: 3× `p[role=alert]` divs →
  kit `Alert variant="destructive"` (kit owns dark-mode handling).
- **Verification:** tsc 0 · lint 0 errors · 275/275 tests · coordinated
  rebuild + swap → browser E2E: mismatch path (invalid Field, FieldError
  text, describedby, no double alert), keyboard tab activation, 900px.

## [ISSUE-073] — 2026-11-13 — Auth forms migrate to Field grammar (D24 opportunistic pass)

The landing-funnel auth surface (login/signup/forgot/reset + create-org) was the
highest-traffic form still on the pre-D24 `div`+`Label` pattern. Migrated
render-layer only (ADR D24 contract, leads-dialog pilot pattern):

- **AuthPanel** (all 4 modes): 8 hand-rolled label stacks → `FieldGroup`/`Field`/
  `FieldLabel`; `Label` import dropped; 2FA challenge block → tinted `Field`.
- **Field-scoped errors** (`email`/`password`) now render via `FieldError`
  (`role="alert"`, `auth-*-error` describedby ids) under their field with
  `data-invalid` ↔ `aria-invalid` pairing; form-wide errors (rate limit,
  network, wrong 2FA code) stay in the Feedback alert — no double display.
- **CreateOrgPanel**: 2 fields → Field grammar; industry `SelectTrigger` drops
  the redundant `aria-label` (FieldLabel `htmlFor` owns the name).
- **Verification:** tsc 0 · lint 0 errors (5 pre-existing warnings) · 275/275
  tests · coordinated D23 rebuild + watchdog swap → browser E2E on the fresh
  artifact: wrong-password FieldError contract (data-invalid, aria-invalid,
  describedby, no form-wide alert), golden-path sign-in → dashboard, signup
  AR/RTL desktop + 390px mobile.

## [ISSUE-072] — 2026-11-13 — shadcn UI engineering system (Field grammar + last hand-rolled bits retired)

Mission-driven shadcn audit (official skill + CLI evidence): the UI layer already met
the bar (0 physical direction classes, semantic tokens everywhere, 33/33 dialogs
titled, uniform state trio); adopted the installed-but-unused Field kit and retired
the remaining hand-rolled micro-affordances (ADR **D24**):

- **Field grammar pilot** (D21's "next form-polish pass"): leads add-lead dialog →
  `FieldGroup`/`Field`/`FieldLabel`/`FieldError` — `data-invalid` on the Field pairs
  with `aria-invalid` on the control, `role="alert"` + `aria-describedby` ids kept.
- **Kit sweeps:** auth-panel demo divider → `FieldSeparator`; notification-popover
  empty → shared `EmptyState` (compact); quota-banner meter → `Progress` primitive;
  direct `Loader2` in route/app loaders → localized `ui/spinner`; `cn()` on the
  overview status dot; `size-*` square pairs on the share page (7 files).
- **Deliberate non-adoptions, evidenced (D24):** Badge inside `<button>` (HTML
  phrasing-content validity), `data-icon` (kit implements `[&_svg]` sizing, not
  data-icon CSS), RHF+zod client layer (manual contract works, uniform), sidebar
  migration (B5 stays D21-ordered), internal registry project (`ui-bits` families
  already fill the role).
- **AGENTS.md** gains the permanent "UI engineering (shadcn)" section — skill-first
  workflow, search order, Field grammar, styling laws, browser-on-:3000 gates.
- **Verification:** lint 0 errors · tsc 0 · 275/275 tests; coordinated production
  build exit 0 → watchdog artifact swap → browser E2E on the fresh artifact
  (AR-RTL dashboard, Field dialog invalid path, EmptyState, EN/LTR, dark, 390px).

## [ISSUE-071] — 2026-11-13 — Publish always works: production serving + watchdog v5.0

User report: the public link (https://wasil.space-z.ai/) is "always not working".
Root-caused to THREE stacked failures, all fixed (ADR **D23**):

- **Serving architecture swap:** port 3000 now serves the **production standalone
  build** (the same artifact class the platform deploy runs) instead of the
  Turbopack dev server — anon memory 1.8GB → **174MB** (−90%), no cold-compile
  stalls, no guard-restart flapping. `scripts/serve-production.sh` is the single
  boot entrypoint (package.json `dev` → platform `dev.sh` → production serving
  after every sandbox recycle; legacy `next dev` kept as fallback when no artifact
  exists yet).
- **Bind-address fix (FC deploy killer):** Next standalone uses `process.env.HOSTNAME`
  as the bind address; container runtimes always set HOSTNAME → server bound the
  container IP and the gateway's `localhost:3000` upstream refused (observed live).
  On FC this times out the deploy health check even when the build succeeds. Fixed
  in both the boot entrypoint (forced `0.0.0.0`) and the produced artifact
  (`build` script pins `hostname = '0.0.0.0'` in every tarball).
- **Watchdog v5.0 (race-hardened publish coordination):** detects builds EARLY
  (processes OR a fresh `/tmp/build_fullstack_*` dir without its tarball — the
  exact race that killed the 20:42 build), stops dev memory donors immediately,
  checkpoints the SQLite WAL repeatedly during the build (packaging `cp -a` can
  tear a 1.85MB hot WAL), keeps :3000 up through the whole publish, and swaps to
  the fresh artifact after a successful build (deferred restart mid-build; old
  artifact keeps serving on failure). Prod RSS guard 1GB; append-mode logs.
- **E2E proof (decisive):** platform `.zscripts/build.sh` beside the live server →
  exit 0, 56MB tarball, **40/40 health polls 200 (preview never dark during
  publish)**, zero new kernel OOM kills; packaged DB extracted and verified
  (self-contained, no WAL sidecars, demo agent present); packaged `server.js`
  verified FC-safe. Production serving browser E2E: SSR landing (AR RTL) + login →
  full dashboard + widget routes. lint 0 errors · tsc 0 · 275/275 tests.
- **Follow-up for the operator:** the public link activates on the next
  user-initiated platform publish (the FC deploy step is platform-side and cannot
  be triggered from the sandbox).

## [ISSUE-070] — 2026-11-13 — Landing SSR + structured data (SEO)

WASIL 2.0 gap analysis (Chatbase teardown) identified the landing's
`ssr:false` SPA shell as the biggest remaining technical gap: crawlers
indexed zero marketing content. Fixed server-side, no UX regression:

- **SSR landing for signed-out visitors:** `page.tsx` branches on the
  `wasil_session` cookie — no cookie → new `LandingRoot`/`LandingGate`
  server-renders the full landing (first paint = marketing content, not a
  loader) and still revalidates the session client-side, promoting to the
  unchanged `AppGate` loader-free if a valid session appears; cookie present
  → unchanged SPA gate. `Landing` becomes a static import (dynamic
  `ssr:false` was the blocker; dynamic `ssr:true` would hydration-mismatch
  its loading fallback). Proof: `curl /` now returns the hero H1, FAQ copy,
  SAR prices and JSON-LD (162KB vs the old loader shell); EN cookie path
  server-renders English.
- **JSON-LD @graph** (`src/lib/server/seo.ts`): Organization, WebSite,
  SoftwareApplication (SAR plan offers from `plans.ts`; ENTERPRISE excluded
  — by-quotation is not a 0-price Offer), FAQPage (answers from the same
  marketing dict the accordion renders). Injected via `page.tsx`; 6 pin
  tests in `tests/unit/seo-jsonld.test.ts` keep schema and page in lockstep.
- **Honest sample-data label:** bento chart metrics (128/34/+18%…) now carry
  "بيانات تجريبية للتوضيح / Sample data for illustration" (visible caption +
  sr-only), matching the trust-strip honesty precedent.
- **Environment heal:** dev DB was missing the `public-demo` agent (landing
  widget 404 embed_invalid) — restored via the idempotent demo seed
  (`POST /api/auth/demo-login`); no direct DB writes. Static
  `public/robots.txt`/`sitemap.xml` kept (more complete than app metadata
  routes, which 500 on conflict — attempted and reverted).
- Verified: SSR curl proofs above · browser AR-RTL (`ar/rtl`, no hydration
  warnings) · EN toggle (`en/ltr`) · demo widget E2E chat with grounded
  reply + citations · landing → login → dashboard gold path · lint 0
  errors / tsc 0 / 275 tests (28→29 files).

## [ISSUE-069] — 2026-11-13 — Landing competitive upgrade + Saudi agent templates

Gap analysis vs Chatbase (site, pricing, review signals) and a code-verified
honesty pass, then two shipped improvements:

- **Landing — Comparison section (`#comparison`):** category-level
  "واصل مقابل المنصات العالمية" table — Arabic-first/Saudi dialect, flat SAR
  subscription (no credit meters), WhatsApp + widget day one, AI+human shared
  inbox, real agent to try on the page before signup, 5-minute no-code setup.
  Every Wasil cell was verified in code before publishing
  (plans.ts, `/api/audit`, totp.ts, WhatsApp routes, widget.js); the
  "typical global platforms" column states only patterns those platforms
  publish about themselves — no named-competitor claims, no fabricated metrics.
- **Landing — Capabilities band:** channels/capabilities that ship today
  (widget, WhatsApp Cloud API, public API + webhooks, appointments, custom
  API actions, human handoff) and enterprise security fundamentals (per-org
  isolation, roles, audit log, 2FA).
- **Nav/footer anchor** "لماذا واصل / Why Wasil" and hero trust chip
  "أسعار بالريال بلا مفاجآت / Transparent SAR pricing".
- **Product — Saudi agent templates:** `src/lib/agent-templates.ts` ships 5
  bilingual templates (e-commerce, real estate, clinic, restaurant,
  professional services) as chips in wizard step 1; one tap prefills the
  business description (which becomes the agent's instructions), greeting,
  purpose, and Saudi tone — everything stays editable.
- Verified: lint 0 errors / tsc 0 / 269 tests (incl. i18n parity) /
  browser E2E in AR-RTL and EN (both sections render, RTL grid flips,
  public demo widget boots, wizard template prefill confirmed through
  purpose + tone steps).

## [ISSUE-068] — 2026-11-13 — Publish pipeline OOM: build-aware watchdog stand-down

The publish failure ("Sorry, there was a problem deploying the code")
diagnosed to root cause and fixed:

- **Root cause:** the platform's publish runs `.zscripts/build.sh` beside the
  live dev server; dev (1.4–1.8 GB anon) + `next build` (>1.6 GB peak) exceeds
  the 4 GB sandbox → kernel OOM killed the build **twice** (12:50 + 13:06:
  empty build dirs, `dmesg` kill of pid 6041) → no tarball → deploy failed.
  The D18b law ("never build beside dev") was being violated by the platform
  flow itself, deterministically.
- **Fix (watchdog v4.2):** build-aware stand-down — when `next build` /
  `bun run build` processes appear, the watchdog stops dev within one 15 s
  poll, skips supervision while the build runs, and resumes normally after
  (dev returns via the regular health check; preview is dark ~1–2 min during
  publish).
- **Two latent bugs found and fixed while verifying:** (1) the restart child
  inherited the flock fd — the dev chain held the single-instance lock
  forever, silently blocking every future watchdog spawn; the spawn now
  closes fd 9. (2) ISSUE-067's pidfile fast path skipped arming when a dead
  watchdog's PID was recycled (`kill -0` false positive) — the self-arm now
  spawns unconditionally and flock alone arbitrates.
- **E2E proof:** with dev + watchdog live, the platform's own build.sh
  completed — stand-down logged 13:14:47, **43 MB deployable tarball**
  produced 13:15:36 (packaged DB + standalone included), no OOM, dev back at
  13:17:37, health 200. The next publish will build cleanly and land the
  D19-fixed artifact on the live URL.

## [ISSUE-067] — 2026-11-13 — Preview outage: self-arming dev watchdog + publish verification

User-reported preview outage; two independent root causes diagnosed and one
fixed in code, one cleared for the next publish:

- **Preview:** a sandbox recycle lost the manually-started watchdog and the
  unguarded dev server ballooned to **2.0 GB anon RSS** (> the 1.72 GB
  guard line) — alive but thrashing, hence intermittent failures. Fix: the
  watchdog now **self-arms** — `package.json dev` (the platform's own boot
  entrypoint) spawns it via a pidfile fast path, and a **flock** lock in
  `scripts/dev-watchdog.sh` guarantees exactly one supervisor regardless of
  how many boots race. Second invocations exit 0 silently; server boot never
  depends on arming success. Verified: fresh `bun run dev` boot auto-armed
  watchdog 3441 (pidfile written), direct second invocation self-exited,
  browser golden path green.
- **Published (wasil.space-z.ai 500):** the deployed standalone artifact
  predates the D19 boot fix — not a bug in current code. Proof: `bun run
  build` (52 s, standalone output) booted exactly like the platform's
  start.sh (packaged DB, NODE_ENV=production) → health `{"checks":{"db":
  "up"}}`, login/plans/landing all 200, and the log shows the D19
  per-deployment-secret fallback firing — the code path the stale artifact
  lacks. The 500 clears on the next platform publish of this workspace.

## [ISSUE-016] — 2026-11-13 — Backup/restore runbook + drill (unblocks PDPL)

Data-protection baseline, executed end-to-end:

- **Backup:** `scripts/backup.sh` — consistent SQLite snapshot via
  `VACUUM INTO` (bun:sqlite; no sqlite3 CLI/daemons/root in the sandbox),
  secret bundle (`.env` + `.auth-secret` when present, 0600), sha256
  manifest, keep-7 retention under gitignored mode-0700 `backups/`.
  Measured: 43 ms, 452 KB.
- **Restore:** `scripts/restore.sh` — verifies the manifest before copying,
  hard-refuses the live DB path, lands DB + secrets on scratch targets.
  Measured: 9 ms. Promotion = stop, swap, start.
- **Drill (executed):** restored bundle → boot on `db/drill.db` with an
  overridden `DATABASE_URL` (proven via process env + WAL files) →
  `/api/health` 200 `{"checks":{"db":"up"}}` in 3 s → login 200 → 8-table
  row-count parity → teardown verified (live DB back on `db/custom.db`,
  watchdog healthy, browser pass).
- **Docs:** `docs/backup-restore-runbook.md` (cron lines verbatim, secrets
  handling, sweeper data-loss honesty, litestream upgrade path,
  ISSUE-014/015 pointers) + DECISIONS **D22**. RPO 6 h / RTO ≈ 1 min.
  Honest scope: dev encryption is disabled (zero `enc1:` rows) — the
  silent-decryption-break control is secret byte-identity via the manifest;
  the production decrypt step is documented in the runbook.

## [ISSUE-012] — 2026-11-13 — Webhook audit + replay tolerance (critical security debt)

Closed the critical webhook-security debt that blocked ISSUE-027/030:

- **Endpoint audit:** `docs/security-endpoint-audit.md` — 86 `route.ts` files
  triaged; the 8 external-payload endpoints named with caller, credential
  mechanism and file:line; conclusion: zero endpoints mutate state on
  unverified payloads. Raw-body-first rule documented for all future webhooks.
- **WhatsApp replay tolerance:** new `src/lib/server/webhook-replay.ts` —
  stale timestamp envelopes (> 300 s) are acked (200) but not acted on, and a
  bounded seen-id cache (TTL anchored at first sight) absorbs Meta redelivery
  bursts — including the in-flight `after()` drain race that the
  `providerMessageId` dedupe alone cannot close (the row isn't persisted until
  the drain runs). The cache marks on the SUCCESS path only, so transient
  skips (rate limit, unroutable tenant) stay unmarked and their redelivery is
  still processed. HMAC verification and all status codes unchanged.
- **Tests:** `tests/integration/whatsapp-replay.test.ts` (4 pins: fresh
  control, stale → no state change, replayed → enqueued exactly once,
  absent/garbage timestamp → backstops). Live fail-closed curl matrix:
  unconfigured secret → 503 on both webhooks. 265 → **269 tests**.

## [ISSUE-066] — 2026-11-12 — Production-readiness audit R5 (3 auditors + independent verifier)

Fifth evidence-driven round, run in ponytail mode (smallest effective team).
Fixed: team DELETE F-17 peer-admin guard; chat-engine suspension state
re-read INSIDE the turn lock (queued turns no longer run billed replies on
human-owned threads); knowledge cap made transactional; Stripe superseded
subscription cancelled at period end on plan change; staff reply to RESOLVED
threads now 409s (terminal-state parity with takeover); WhatsApp legacy
verify-token compare timing-safe; widget daily ceilings no longer burn on
idempotent resumes; inbox confirm dialogs close on settle; skip-link targets
focusable; localized jump-to-end labels; add-source dialog Enter-submit;
color swatches aria-pressed; 2FA cancel clears password; footer links via
Link. Deferred with recommendations: WhatsApp no-agent drop persistence,
staff LLM metering, agent-delete cascade semantics, next/font migration.
259 → 265 tests. Matrix: `docs/archive/2026-11-12-audit-r5-matrix.md`.

## [ISSUE-065] — 2026-11-12 — Production-readiness audit R4 (RTL & Arabic completeness)

Fourth audit round, driven by the "fully RTL, not LTR" directive. Three
parallel auditors (views / i18n / kit+CSS) + independent verifier over the
whole diff. ~20 deduped findings, all dispositioned in
`docs/archive/2026-11-12-audit-r4-matrix.md`. Fixed this round:

- **RTL typography:** 2FA login placeholder no longer letter-spaced
  (`placeholder:tracking-normal` — Arabic joining restored on the login
  touchpoint); EmptyTitle (every empty state) gained `rtl:tracking-normal`.
- **Numerals:** the 5 AR dict values with hardcoded Arabic-Indic digits
  (`آخر ٧ أيام`, OTP/password copy) converted to the product-standard
  Western digits; new `tests/unit/i18n-numerals.test.ts` (15 pins) prevents
  regression; analytics chart tooltip locale now follows the app language
  (no more Arabic separators in EN).
- **Arabic grammar:** crawler crawl/failed toast routed through `pluralAr`
  with new `crawledFew`/`crawlFailedFew` keys (3–10 counts take the plural
  noun: "8 صفحات").
- **Kit logical classes:** calendar range-start/end + first/last-day rounding
  physical→logical (`rounded-s/e-md`, RTL range caps mirror correctly —
  browser-verified with a live range selection); scroll-area vertical gutter
  `border-s`; pagination prev/next + breadcrumb separator chevrons mirror
  (`rtl:-scale-x-100`); orphan sidebar kit `end-1`/`border-s`/mirrored 1px
  nudges.
- **App views:** error-page digest label flows in page direction (digest
  isolated in `<span dir="ltr">`); chat-widget send icon uses the `flip-rtl`
  utility instead of inline transform; agent-detail share ExternalLink
  mirrored; login-view logo link localized aria-label.
- **Bidi & diagnostics:** help dev-FAQ code tokens wrapped in U+2066/U+2069
  isolates (coherent LTR runs inside Arabic prose — browser-verified);
  missing i18n keys now warn in dev instead of leaking raw dict paths.

Gates: lint 0 errors (5 pre-existing warnings) · tsc exit 0 ·
**259/259 tests** (244→259) · AR-RTL/EN × desktop/mobile browser pass ·
independent verifier VERDICT: APPROVE.

## [ISSUE-064] — 2026-11-11 — Production-readiness audit R3 (5 parallel auditors, cross-team challenge)

Third audit round targeting the newest fixes (highest regression risk) + AI
surfaces. 22 findings + 5 test-quality items, all dispositioned in
`docs/archive/2026-11-11-audit-r3-matrix.md`. Fixed this round:

- **Data/integrity:** per-agent RAG vector-cache key (agent B no longer loses
  its own knowledge to agent A's warm cache) + org-prefix invalidation sweep
  + integration pin; Stripe webhook stale-event replay guards (checkout
  event.created vs planActivatedAt + superseded-subscription-id checks on
  updated/deleted); transfer-ownership conditional demotion inside the tx
  (two-OWNER race closed); WhatsApp thread-resolution keyed lock (no split
  histories); simulator contact P2002 fallback; inbox index
  `@@index([orgId, lastMessageAt])`.
- **Security:** cross-origin redirect hops no longer re-send caller headers
  (webhook HMAC / action auth); cron/retention prod gate no longer exempts
  DEMO_MODE; custom-action results demoted ASSISTANT→USER (injection-weight);
  requireApiKey gained the org-suspension gate.
- **Frontend/RTL:** Switch thumb no longer escapes the track in RTL
  (browser-verified geometry); marketing hamburger touch target 44px; help
  disclosure marker mirrors in RTL; share card → D20 rounded-2xl p-6;
  dialog/sheet close → focus-visible recipe; share-page SSE error frames get
  code-keyed localized copy (widget parity); inbox lost-race 409 refetches
  immediately; appointment P2034 → localized 409; FAILED knowledge ingest no
  longer toasts success.
- **Ops:** `PRAGMA synchronous=NORMAL` + `connection_limit=1`; vitest WAL/-shm
  sidecar cleanup.
- **Tests:** 240 → **244 green** — new per-agent RAG cache pin; brute-force,
  enumeration-equalizer, revoked-key and retention-boundary pins strengthened;
  GATE-R3 (independent verifier, PASS) added redirect-hop header + API-key
  suspension pins and corrected the finding count to 22.

## [ISSUE-063] — 2026-11-11 — Production-readiness audit R2 (5 parallel auditors, 44 findings dispositioned)

Second full audit round (after 062): security & API, database, frontend/RTL/i18n,
functionality/journeys, performance/test-gaps — every finding dispositioned in
`docs/archive/2026-11-11-audit-r2-matrix.md`. Fixed this round:

- **Security:** delivery-time SSRF closed (`guardedPublicFetch` per-hop checks +
  manual redirects on webhook deliver/test + custom actions), email HTML
  escaping, forgot-password per-email mail-bomb bucket, 2FA enable password
  re-auth (server + dialog), 2FA lost-device recovery (reset clears TOTP).
- **Data:** 5 new schema indexes/uniques (contact-purge full scans eliminated,
  WhatsApp thread lookup, channel/contact race uniques + P2002 fallbacks, 3 dup
  contacts deduped), retention now purges Notification/AnalyticsEvent (PII
  cutoff), conditional single-use email tokens, crashed-ingest boot sweep.
- **Functionality:** ACTIVE agents re-publish (version snapshots + Publish
  update), partial AI replies persist on mid-stream failure, takeover RESOLVED
  guard + 409 arbitration, appointment double-booking TOCTOU closed, simulator
  agent selection.
- **Frontend/perf:** 21-site touch-target sweep, /login h1, share-page semantic
  tokens, help-view PageHeader, localized DialogFooter, marketing gap grammar;
  Landing + 5 views lazy-loaded, 18 whole-store subscriptions → selectors.
- **Tests:** 174 → **238 green** — auth-flows, api-key-auth, team-lifecycle
  (P0) + i18n AR/EN parity pins.

## [ISSUE-057…061] — 2026-11-10 — Design-system waves 2–5 executed (056 fix plan complete)

All five wave issues from the ISSUE-056 design-system audit executed and closed —
the 15 remaining verified findings are now fixed, browser-verified per wave:

- **058 focus rings:** one recipe (`outline-none focus-visible:ring-[3px] ring-ring/50`)
  across kit/app/auth/marketing; `ring-offset` grammar retired everywhere.
- **057 callouts:** kit Alert gains info/warning/success; destructive carries the
  canonical `/30+/10` tint; ErrRetry grows an `errorMessage` slot; **14 query-error
  shapes** → ErrRetry; auth Feedback delegates to Alert (role preserved); danger
  zones, form-error pills and chat-bubble tints normalized.
- **059 shared controls:** FilterChips / IconChip / SearchField extracted to ui-bits —
  3 chip grammars, 4 icon-chip scales, 5 search geometries unified (ps-8 drift fixed;
  platform bare search adopted; analytics segmented + inbox Select variants documented).
- **060 surface rhythm:** card scale declared (DECISIONS.md D20); **/help route + in-app
  Help unified on one shared FAQ module** (`help-faq.ts`) — stale file-upload copy fixed
  on both; platform console loads shaped skeletons; wizard pending state is a status region.
- **061 policy & polish:** toast-tone policy (46 success + 5 error re-tones), share-page
  chrome centralized in a `CHROME` palette, skeleton tint → neutral `bg-muted`, orphan-kit
  ADR (D21, retain with adopters named), touch targets `size-11 sm:size-9` sweep
  (incl. share-page CSAT + scroller buttons), agents card interactive-in-interactive fixed
  (title-button activation, BR-01 parity).

Each wave: lint 0 errors · tsc 0 · 174 tests green · live AR/RTL (+EN/dark spot checks)
browser evidence · single-commit ff-only merge.

## [ISSUE-062] — 2026-11-10 — Production-readiness audit (4 parallel auditors) + fix waves

- **Audit:** architecture / design-system / backend-security-DB / QA-perf-observability
  auditors ran in parallel over the full inventory (86 API routes, 22 models, 12 views,
  20 journeys) — 45 findings, 0 P0 · 4 P1 · 17 P2 · 24 P3, all dispositioned with a
  coverage matrix (`issues/closed/062-…md`).
- **Security:** invite tokens hashed at rest (sha256 + one-time raw + prefix-only list);
  verify-email handler hardened; LLM endpoints (summary/suggest-reply) rate-limited.
- **Performance:** RAG vector cache kills the 4000-row JSON-parse scan per chat turn;
  analytics overview 26+6N → 31 constant queries (SQL day-bucketing); entitlements
  computed once per turn; OverviewView lazy (recharts out of first paint); SQLite WAL +
  busy_timeout + connection_limit=1.
- **Frontend/DS:** micro-type tokens (`--text-2xs/3xs`, 59 sites swept), chart-3 contrast
  fix, PageSpinner localized labels, aria-hidden sweep, mobile pane-switch 44px targets,
  radius grammar alignment, dead knowledge file-upload affordance removed, demo-seed CTA
  demo-gated.
- **Observability:** Sentry `onRequestError` (server 500s), compliance audit trail for
  login/login-failed/password/2FA/org-switch, prod access logs info, webhook-quarantine
  warn, unhandledRejection/uncaughtException handlers.
- **Tests:** 141 → **176** (+35 pins): chat-engine reservation/settle/release + real SSE
  frames + scrubber identity, TOTP RFC vector, logger redaction matrix, health shape,
  handleApiError/requestId + API_ERROR_CODES full set, retention sweep idempotency, quota
  month-boundary flake fixed.
- **DoD:** tsc 0 · lint 0 errors (5 pre-existing warnings) · tests 176 green ×3 · health
  up · WAL verified live · browser pass AR/RTL + EN + dark + mobile 390×844 + widget page
  (0 page errors) · SEC-1 verified end-to-end via API.

## [ISSUE-056] — 2026-11-10 — Design-system audit (QA + design teams) + wave-1 fixes

- **Audit:** QA (22 findings) + design-consistency (22 findings) agents swept all 55 kit
  files, shared, 16 view dirs, marketing, chat share page, chrome routes, tokens and
  i18n dicts — ≈40 unique findings: 0 critical · 7 high · 17 medium · 20 low. Clean
  sweeps confirmed (RTL physical classes, z-index, dark tokens, target=_blank, alts).
- **Fixed now (20):** missing `common.errorDesc` dict key (ErrRetry rendered a raw key);
  /login deep-link hydration (server-side `searchParams` → `deepLink` props — kills the
  mismatch on every "Start free" click); Toaster moved inside theme+i18n providers with
  `dir` + mirrored position (verified live: bottom-left in RTL); Spinner decorative-by-
  default + localized labels; MessageScroller localized sr-only labels; kit RTL batch
  (alert-dialog `text-start`, marker, bubble, calendar range corners, toggle-group,
  input-otp, command, field, menubar/context chevrons); login back-arrow grammar fixed;
  /help page gets the real BrandMark; 16 DropdownMenu items `onClick`→`onSelect`;
  7 tooltip-wrapper `tabIndex={0}`→`-1`; 26 decorative icons `aria-hidden`; stable row
  ids for removable lists; 2FA copy toasts; billing sandbox-banner load guard; © year
  hydration guard; `dir="auto"` on user strings; warning-tint/hover/radius unification.
- **Planned (15, filed as open waves):** 057 error&callout system · 058 focus-ring
  grammar · 059 shared controls (FilterChips/IconChip/SearchField) · 060 surface rhythm
  · 061 toast tones + chat chrome + kit policy ADR.
- **Verified:** lint 0 errors · tsc 0 · tests 141 (139+2todo) baseline · health ok ·
  agent-browser: signup deep-link zero console errors, /help BrandMark live, 2FA copy
  toast `dir=rtl` bottom-left localized.

## [ISSUE-055] — 2026-11-10 — Avatar-only user-menu trigger (comparison-driven)

- **User question:** drop the chevron and name, avatar only — compare and pick the
  best option.
- **Decision (recorded in issue):** avatar-only wins over chip (A), avatar+chevron (C),
  and name+avatar (D) — it is the canonical shadcn dashboard-01 `user-nav` pattern and
  the ecosystem standard (Google/GitHub/Linear/Notion/Vercel), turns the topbar into
  four identical size-10 circular 44px controls, and makes desktop match what mobile
  already was.
- **Mitigations for lost cues:** hover halo + `title={name}` tooltip +
  `data-[state=open]:bg-accent` pressed feedback; name-aware `aria-label` unchanged.
  `ChevronDown` import kept (org-switcher chip still uses it).
- **Verified:** lint 0 errors · tsc 0 · tests 141 (139+2todo) baseline · health ok ·
  agent-browser: AR topbar 4 equal circular controls, EN mirrored, mobile 390×844
  edge-safe, AR golden-path sign-out → logged-out landing — zero console errors.
- **Ops:** dev server restored under `scripts/dev-watchdog.sh` v4.1 (detached).

## [ISSUE-054] — 2026-11-10 — User-menu redesign: minimal account menu, no duplicated links

- **User feedback:** menu had too many details and duplicated links; redesign with
  shadcn best practices requested (implemented by the designer agent).
- **De-duplicated:** removed "Help Center" and the ADMIN-gated "Settings" items from the
  account menu — both are sidebar nav items. Principle now encoded in a comment: the
  account menu holds identity + account-scoped actions only; app navigation lives in the
  sidebar and is never duplicated across surfaces.
- **Minimal identity header:** role badge, platform-admin badge, and active-org row
  removed (org is in the sidebar org-switcher chip; role is in Settings → Members).
  Header is now the canonical shadcn user-nav identity: avatar + name + email, `py-2`
  rhythm; `w-60` → `w-56`.
- **Preserved:** keyboard-safe sign-out (`onSelect` + full cache/state clear), named
  trigger `aria-label`, rotating chevron, inline `dir="ltr"` email pattern, `align="end"`
  + `collisionPadding={8}`; `Building2` import dropped; i18n `helpCenter` key left
  intentionally.
- **Verified:** lint 0 errors · tsc 0 · tests 141 (139+2todo) baseline · health ok ·
  agent-browser: AR menu = identity + separator + تسجيل الخروج only, Escape closes, EN
  mirrored, mobile 390×844 edge-safe, golden-path sign-out → logged-out landing —
  zero console errors.

## [ISSUE-053] — 2026-11-10 — Avatar & user-menu best practices (registry audit + a11y fixes)

- **Registry audit:** `ui/avatar.tsx` and `ui/dropdown-menu.tsx` diffed against the live
  shadcn `new-york-v4` registry — byte-identical except our deliberate RTL upgrades
  (`right-0`→`end-0`; `pl/pr/ml/mr/left`→`ps/pe/ms/me/start` + `rtl:-scale-x-100`). Kit is
  ahead of the registry; no refresh (registry still ships physical utilities).
- **Fixed (a11y, keyboard):** sign-out used `onClick` on a Radix `role="menuitem"` —
  Enter/Space never fired it, so keyboard-only users could not sign out. Moved to
  `onSelect`; verified live (keyboard open → arrows → Enter signs out / navigates).
- **User menu:** trigger gains `type="button"`, name-aware `aria-label`
  ("User menu — <name>" — the visible name is hidden on mobile), rotating chevron
  (mirrors org switcher); destructive item separated; new ADMIN-gated Settings item
  (absent for support/viewer roles, mirrors sidebar gate); `collisionPadding={8}` keeps
  the menu off viewport edges on mobile; hamburger icon `aria-hidden`.
- **Verified:** lint 0 errors · tsc 0 · tests 141 (139+2todo) · health ok · agent-browser:
  owner AR menu (Settings present), keyboard nav + keyboard sign-out, support-agent gate
  (no Settings), EN LTR menu, mobile 390px collision padding — zero console errors.

## [ISSUE-052] — 2026-11-10 — User avatar best-practice review & polish

- **Fixed (AR initials):** the definite article polluted fallback initials —
  "عبدالله الراشد" rendered "عا"; Arabic "ال" is now stripped from 3+ letter words →
  "عر" (verified live across members/leads: نش، سد، رع، خش، لش، مو، رر، فم، عا).
- **Fixed (derivation):** grapheme-safe code points (emoji names no longer split into half
  glyphs → "U🦄"); emails derive initials from the local part split on `. _ -`
  ("sara.w@…" → "SW") instead of swallowing "@…".
- **Changed (sizing):** numeric `size` prop with proportional font (0.35×, min 10px)
  replaces the fixed `text-xs` that read wrong at 32–44 px; explicit px sizing; 9 call
  surfaces migrated (header trigger 36, identity row 40, lead sheet 44, list rows 32/36).
- **A11y:** `aria-hidden` moved to the avatar root (decorative by contract — name always
  visible beside it); `referrerPolicy="no-referrer"` on images; trigger chevron hidden
  from AT. Kept: curated ≥4.5:1 palette, deterministic color hash, fallback-first Radix
  primitives, 44px chip target, focus ring.
- **Verified:** lint 0 errors · tsc 0 · tests 141 (139+2todo) · health ok · agent-browser
  AR+EN, desktop+mobile, user menu / team / leads — zero console errors.

## [ISSUE-051] — 2026-11-10 — BrandMark hydration fix (static gradient id) + poisoned path deleted

- **Fixed:** React hydration mismatch on every BrandMark (`linearGradient id="wasil-g-…"`
  differed between server HTML and client props). `useId()` allocates by render-order
  position, so HTML/JS version skew (the same delivery-layer caching that poisoned
  `/logo.svg` in ISSUE-049) broke hydration for the whole page. The gradient id is now a
  module constant `wasil-brand-gradient` — byte-identical defs in every instance share it
  safely; immune to any skew. BrandMark is hook-free and can render in Server Components.
- **Changed:** route-level `src/app/loading.tsx` now shows the real Wasil mark instead of a
  hand-rolled `Sparkles` chip — the last brand-drift surface, all 13 logo surfaces now share
  `BrandMark`. Dropped contradictory `role="img"` (kept `aria-hidden`).
- **Removed:** `public/logo.svg` (the scaffold's original Z bytes) — unreferenced; the path
  404s now, killing the stale-cache failure class for good.
- **Verified:** lint 0 errors · tsc 0 · tests 141 (139+2todo) · health ok · `/logo.svg` 404 ·
  agent-browser (clean + logged-in sessions, AR-RTL + EN + mobile): zero console/hydration
  errors on `/`, `/login` and dashboard; quick-login golden path; static gradient id
  confirmed in DOM (`linearGradient#wasil-brand-gradient` ×2).

## [ISSUE-050] — 2026-11-08 — Dedicated /login page (expert decision) + auth panel fixes

- **Decision (PM/design/eng/security/a11y review):** the auth surface moves from the
  landing-page dialog to a **dedicated `/login` page** — every hosted flow (signup with org,
  forgot, reset, 2FA, invite) is full-page-class; the dialog had already needed mobile-clipping
  patches; a real URL gives shareable deep links, reliable autofill and native scroll/back.
  Single surface, no hybrid.
- **Added:** `/login` route (cookie-aware AR/EN metadata, noindex) with a split layout
  (form card + brand panel; single column on mobile), built on a shared `AppProviders` stack
  extracted from `AppRoot`; signed-in visitors redirect into the app.
- **Changed:** landing dialog removed — "Sign in" → `/login`, "Start free"/pricing/final CTAs →
  `/login?mode=signup` (signup preselected); "Try the agent" now opens the embedded demo widget
  (was wrongly opening auth) via a new additive `window.WasilWidget` API in `widget.js`;
  server-generated reset/verify/invite links now point at `/login?…` with a landing shim that
  keeps pre-migration `/?…` links working.
- **Fixed (auth panel):** reset/invite tokens survive a mid-form refresh (cleaned on flow
  completion, not on mount); a wrong 2FA code no longer marks the password field — it clears
  and refocuses the code input; post-login redirect uses the router with the role-aware
  landing preserved.
- **Verified:** lint 0 errors · tsc 0 · tests 141 (139+2todo) · health ok · browser checks:
  AR/EN/mobile layouts, demo-login golden path, CTA intents, widget open, legacy deep-link
  forward, wrong-password error state (`aria-invalid` + alert).

## [ISSUE-049] — 2026-11-08 — Wasil brand restored (cache-proof) after sandbox rollback

- **Fixed:** the old Z logo reappeared because the sandbox rolled back to the pre-fix
  snapshot and `BrandMark` was again `<img src="/logo.svg">` — a path the preview delivery
  layer serves from a stale cache (path-keyed, ignores `?v=`).
- **Changed:** `src/components/shared/brand-mark.tsx` now **inlines the Wasil mark as JSX SVG**
  (zero HTTP fetch — cannot be cache-poisoned); guard comment forbids reverting to `<img>`.
- **Added:** file-convention icons `src/app/favicon.ico` (32×32 BMP-in-ICO), `icon.svg`,
  `apple-icon.png` (180×180); removed `metadata.icons` so favicons are served under hashed,
  immutable URLs.
- **Verified:** lint 0 errors · tsc 0 · tests 141 (139+2todo) · health ok · agent-browser
  AR/EN landing + auth dialog + app shell show the Wasil mark, `img[src*="logo"]` = 0.

## Current status (2026-11-06)

- Core platform complete & verified: auth/tenancy, agent builder, knowledge+RAG, widget,
  inbox+handoff, WhatsApp sandbox pipeline, leads/appointments, analytics, billing sandbox.
- Automated regression suite landed (ISSUE-031): **139 tests passing (2 todo)** via
  `bun run test` (tenant-isolation & security pins; commits `73c0846` + hardening `4846ad2`).
- **Known open bug:** knowledge file upload — client posts to `/api/knowledge/upload`
  (`src/lib/api.ts`) but the route is absent from the tree → 404. Fix scoped in ISSUE-015.
- Production-readiness roadmap: 48 issues in `issues/` (27 open · 21 closed, gate = ISSUE-036).
  Externally blocked: live WhatsApp (Meta), Saudi PSP, ZATCA, native shells.

## Changelog (one entry per review round; newest first)

### [2026-11-08] — auth UX review + unified platform logo (ISSUE-048)
- **BrandMark (new):** `src/components/shared/brand-mark.tsx` — the real `public/logo.svg`
  as one shared component. Replaced the three divergent hand-rolled `Sparkles` chips
  (marketing header, app sidebar, full-screen loader) and the four raw `<img>` one-offs
  (auth panel, footer, legal page, 404) → 8 brand surfaces, one asset, both themes.
- **Auth/CreateOrgPanel:** CreateOrgPanel got a brand anchor + centered heading, its bare
  error `<p>` is now the shared destructive `Feedback` block, and the Industry select's
  `—` placeholder became real copy (`auth.industryPh`, ar+en parity). AuthPanel untouched
  beyond the logo swap — field errors, 2FA challenge, inline forgot link, demo grid and
  the dir-isolated LTR inputs stay as verified.
- DoD: lint 0 errors · tsc 0 · 139 tests passing · health 200 · browser AR-RTL + EN-LTR
  (landing header, auth dialog, dashboard sidebar, user menu regression, 404, dark mode;
  console clean). CreateOrgPanel live render not browser-verified (needs an org-less
  account — destructive to arrange); flagged in the issue.

### [2026-11-08] — shadcn polish wave: avatar, user menu, wizard, Input sweep, kit refresh (ISSUE-047)
- **Kit refresh (shadcn@latest, CLI 4.23.0):** 10 blast-radius components updated to the current
  registry (avatar, dropdown-menu, input, alert, radio-group, button, input-group, label,
  textarea, dialog). Full-registry refresh (54 files + Radix→Base-UI migration) deliberately
  deferred to its own risk-assessed issue. Registry regressions caught & re-fixed: logical
  paddings restored in input-group (RTL), dropdown-menu checkbox/radio/shortcut/inset physical
  utilities → logical, dialog close X `end-4` + localized sr-only label + `text-start` header,
  AlertTitle `rtl:tracking-normal`, AvatarBadge `end-0`; `cn` npm-package imports normalized
  back to `@/lib/utils` (dep removed). Gained: DropdownMenu `variant="destructive"`,
  AvatarBadge/AvatarGroup, aria-invalid input styles, field-sizing textareas.
- **Avatar redesign (12+ sites, zero API break):** gradient depth via `color-mix` light/dark
  stops of the curated oklch palette + inset ring; optional `src` → `AvatarImage` with the
  fallback still guaranteed.
- **User menu:** chip-style trigger (border + shadow), identity row with larger avatar,
  Sign out → destructive variant (red icon/text). F-11 RTL email fix preserved.
- **Agent wizard:** purpose step → real RadioGroup cards (arrow-key nav verified live:
  SALES → ArrowDown → APPOINTMENTS); validation + creation errors → shadcn destructive Alert;
  pending-source remove → ghost icon Button. Full 6-step E2E passed (draft created → detail view).
- **Input sweep:** help-center search raw `<input>` → shadcn `Input` (computed 40/40 start/end
  paddings verified AR-RTL + EN-LTR); source-manager hidden file input documented as the one
  intentional exclusion.
- DoD: lint 0 errors · tsc 0 · 139 tests passing · health 200 · browser AR+EN screenshots clean.

### [2026-11-07] — governance closure batch + production runbooks (ISSUE-002/003/011/021)
- **002 closed** (verified complete: CONTRIBUTING.md + PR template landed earlier;
  commitlint skipped permanently by design).
- **003 closed**: CODEOWNERS moved root → `.github/` (+ /src/ /docs/ lines, TODO marker);
  feature_request.yml gained the optional EP1–EP9 epic dropdown (tracker taxonomy 1:1).
  Deferred (externally gated): contact_links URL + labels sync — need the GitHub remote.
- **011 closed**: dependabot.yml gained the `docker` ecosystem; report-only
  `.github/workflows/advisories.yml` created (weekly `bun audit`, always green, findings
  as ::warning + step summary; `bun audit` verified working on bun 1.3.14; ci.yml
  untouched). All six .github YAML files parse (js-yaml).
- **021 closed**: `docs/runbooks/` — README index + 5 runbooks (server-down,
  memory-pressure, gateway-5xx, db-locked-migration, rollback), fixed
  Symptoms→Diagnosis→Action→Verify skeleton, ≤72 lines each, facts cited by reference.
  Diagnosis commands executed verbatim in-sandbox; verification surfaced a live unguarded
  over-limit state (2.23GB anon, watchdog not running) — remediated by starting the
  watchdog: controlled restart, health 200 in ~15s, forensics preserved, steady 1.36–1.44GB.
- Verified: 139 tests passing (2 todo) · typecheck 0 · lint 0 errors · health 200.

### [2026-11-06] — docs consolidation + cleanup (ISSUE-008)
- `docs/` tree live: `docs/decisions/DECISIONS.md` (ADR index D1–D19 added), `docs/TASKS.md`,
  `docs/CHANGELOG.md` — moved via `git mv` so history follows; 3-line root stubs
  (`DECISIONS.md` / `TASKS.md` / `CHANGELOG.md`) keep every pre-existing citation alive
  (code comments, issue files); `docs/runbooks/` reserved for ISSUE-021.
- Cleanup: stale facts fixed (139 tests passing + 2 todo; 46 issues; next free ID ISSUE-047);
  README dev-ops section de-duplicated into D18 pointers; rounds 1–10 condensed;
  issues/README "Landed" section → CHANGELOG pointer; do-not-regress invariants folded
  into the agent contract; stale `REPOSITORY_ASSESSMENT.md` + `COVERAGE_MATRIX.md`
  archived to `docs/archive/`. Routine-read docs materially smaller (token budget).

### [2026-11-06] — structured logging + request IDs (ISSUE-018)
- `src/lib/server/logger.ts` (new): dependency-free JSON-lines logger — LOG_LEVEL gate
  (debug/info/warn/error; dev default debug, prod default info), emitter-side PII
  redaction (email / Saudi phone / Bearer / secret-keyed fields → `[redacted]`), Node &
  Edge-safe (no node:* imports).
- Request IDs (middleware-less, ISSUE-018 requirement 1): `jsonOk`/`jsonError`/
  `handleApiError` now resolve `x-request-id` (sanitized inbound `[A-Za-z0-9_-]` ≤64,
  else UUID), echo it on every funnel response, log it on funnel lines, and inject it
  into 500 bodies (`details.requestId`) for user-report → `grep dev.log` forensics.
  Widget CORS exposes the header. `route`/`durationMs` deferred to ISSUE-009 middleware
  (ALS enterWith in a callee cannot span the handler body — evaluated and dropped).
- Funnel signature change: `jsonOk`/`jsonError`/`handleApiError` are async;
  17 `withCors(...)`-wrapped widget call sites gained `await`; plain returns transparent.
- Console migration: 24 `console.*` call sites → logger (11× lib/server, 3×
  instrumentation (dynamic import, Edge-safe), 10× route files). Client
  `view-error-boundary` console intentionally kept.
- Verified: 139 tests green, typecheck 0, lint 0 errors; live curls — header echo,
  inbound honored, hostile id rejected → fresh UUID, `grep '"requestId":"test-123"'
  dev.log` hit, PII scan clean; `load-validate.sh` full pass unchanged (A=0 B=0,
  anon steady 2296→2307 MB, no deaths).
- Tracker: ISSUE-018 closed; next free ID `ISSUE-046`.

### [2026-11-06] — shadcn/ui epic, wave 1 (ISSUE-043…045)
- ISSUE-043: idle kit adopted where it accelerates — analytics on ChartContainer/ChartTooltip
  (config-driven AR labels, `--color-*` tokens); custom range = one range Calendar (arSA
  locale, dir-aware, future disabled; 3 orphaned dict keys dropped); appointments chips →
  ToggleGroup single; inbox list + leads sheet → ScrollArea; load-more footers → Pagination
  (infinite-query behavior unchanged).
- ISSUE-044: chat migrated to `@shadcn` chat primitives — message/message-scroller/bubble/
  marker added (+ `@shadcn/react`, `radix-ui`; button synced to upstream current with
  icon-* sizes); `chat-bubble.tsx` rebuilt as composition (per-message textDirection kept);
  playground, inbox log, public chat client all on MessageScroller (hand-rolled
  stick-to-bottom deleted; Provider keyed per conversation; jump-to-latest buttons).
  Widget bubbles use outline variant + inline brand colors (default variant forced
  `text-primary-foreground` over the page palette).
- ISSUE-045: styling sweep — 181× `space-y-*` → `flex flex-col gap-*` (17 files, class-only,
  subagent-executed + reviewed); `dark:` overrides → semantic tokens; semantic exceptions
  documented (Sun/Moon swap, 2 status pulses).
- Verified per issue: typecheck 0 errors, lint 0 errors (1 known warning), 138 tests green,
  browser pass (charts + AR calendar + filters + streaming follow in all 3 chat surfaces,
  light & dark).
- Tracker: ISSUE-040…045 all closed; next free ID `ISSUE-046`.

### [2026-11-06] — shadcn/ui epic, wave 0 (ISSUE-040…042)
- shadcn skill installed (`skills/shadcn/`, gitignored); full-kit usage audit against its rules.
- ISSUE-040: kit refreshed — 6 new primitives (field, input-group, item, kbd, empty, spinner);
  10 components updated from the registry (button class-bug fixed, aria-invalid states);
  RTL-customized kit files (dropdown-menu, select, sheet, dialog, alert, card) deliberately
  kept local, corrupted `data-ighlighted]:` selectors fixed; badge success/warning variants restored.
- ISSUE-041: hand-rolled `ui-bits` layer rebuilt over shadcn primitives (spinner/empty/avatar+fallback/card/alert/progress
  with new `indicatorClassName`); a11y AvatarFallback gap closed; API-compatible for 15+ views.
- ISSUE-042: toast consolidated to sonner — 129 calls / 15 files migrated, legacy toast/toaster/use-toast
  and @radix-ui/react-toast removed; progress toast → `toast.loading`/`toast.dismiss(id)`.
- Verified per issue: typecheck 0 errors, lint 0 errors (1 known warning), 138 tests green,
  browser pass (RTL landing/login/overview/agents/leads; live sonner toast).


### [2026-11-06] — audit, AI-native & GitHub standards
- **Local issue tracker restructured** to `/issues` with lifecycle folders
  `open/`·`in-progress/`·`closed/` (001 & 031 closed; 035 partial-stays-open), stable
  `ISSUE-NNN` ids preserved, bug/feature/task templates added; README now defines the
  explicit manual-only GitHub-sync policy (`github:` frontmatter field).
- **AI-native entry point**: `AGENTS.md` (stack, commands, sandbox memory law, agent
  contract pointers) + thin `CLAUDE.md` pointer — no tool-specific duplication.
- **GitHub community standards**: `.github/ISSUE_TEMPLATE/` (bug & feature YAML forms +
  `config.yml`, blank issues disabled), `PULL_REQUEST_TEMPLATE.md`, `CODEOWNERS`,
  `dependabot.yml` (github-actions + bun), plus root `LICENSE` (proprietary),
  `CONTRIBUTING.md`, `SECURITY.md` (disclosure policy + SLA).
- **CI runs the regression suite**: new `test` job (`bun run test`) alongside lint,
  typecheck, build.
- **Dead code removed** (verified 0 importers): `src/components/ui/form.tsx` and its
  orphaned deps `react-hook-form`, `@hookform/resolvers`.

### [2026-11-06] — repo hygiene
- Docs reorganized & deduplicated (CHANGELOG introduced; archive created).
- ISSUE-001 executed: runtime DB `db/custom.db` + `upload/*` + `.zscripts/*.pid` untracked
  and ignored (files kept on disk); idempotent seed CLI added (`bun run db:seed`); fresh
  clones bootstrap with `bun run db:push && bun run db:seed`.
- Dead files removed: inert Tailwind v3 `tailwind.config.ts` (TW4 is CSS-first `@theme`),
  orphaned `tests/*.sh` platform smoke scripts, `download/` placeholder.
- Standards added: purpose-grouped `.gitignore`, `.dockerignore`, `.editorconfig`;
  `server-only` declared as a real dependency (needed by the seed CLI outside Next's bundler).
- Historical `agent-ctx/` build notes archived to `docs/archive/agent-ctx/`.

### Rounds 1–10 (condensed — full narrative: `docs/archive/PROGRESS-rounds-1-10.md`)
- R1–R3: dual-mode sessions (bearer + cookie), first-org creation fix, engine-level quota guard,
  SSRF redirect/DNS hardening, webhook idempotency, cross-tenant routing fixes, PDPL export,
  invite deep-links, CORS + body-size caps, timing-safe HMAC, WCAG AA token contrast.
- R4–R6: WhatsApp GET verify + webhook actually executes turns, file-upload first ship,
  org-wide knowledge sources, rate-limits before body parse, visitor persistence before guard,
  per-turn serialization, single directive scrubber, bounded URL ingestion.
- R7–R8: session/widget tokens hashed at rest (D14), WhatsApp routing by indexed phoneNumberId,
  CSRF same-origin proof for bodyless POSTs (D15), quota reserve→settle→release (D16),
  URL view sync, settings dirty-guard.
- R9–R10: widget rating hydration + RTL select overlap fixes, dev-server OOM root-cause +
  watchdog (D18), production 500 root-caused to env (D19), caps tuned by measurement (D18a),
  full load validation green (0 failed requests, 0 kernel kills).

## Verification (standing)

| Check | Command | Status (as of 2026-11-15, ISSUE-102) |
|---|---|---|
| Tests | `bun run test` | 349 passed, 2 todo |
| Types | `bun run typecheck` | 0 errors |
| Lint | `bun run lint` | 0 errors, 20 warnings (all pre-existing) |
| Load/memory | `scripts/load-validate.sh` | 0 failed requests, 0 OOM kills, anon 1.44–1.57GB (2026-11-06 · D18a; re-run required on hot-path changes) |
| Browser E2E | manual rounds + golden path | latest: Mission Control QA — `audit/mission-102-*.png` (2026-11-16; AR/EN, light/dark, 390px, zero console errors; post-fix no-drift re-check live) |
