# issues — Local Markdown Issue Tracker (master index)

Offline-friendly GitHub Issues alternative. One file = one issue: `open/|in-progress/|closed/NNN-slug.md`
with front-matter id `ISSUE-NNN`. Evidence snapshots (early repo assessment + coverage matrix)
live frozen in `docs/archive/` — the master index below is the live source of truth.
Landed-work history lives in the root `CHANGELOG.md`; per-issue verification
digests live in the closed issue files (pre-ISSUE-131 digest log frozen at
`docs/archive/CHANGELOG.md`).

## Layout & status

```
issues/
├── open/          ready or queued — the backlog
├── in-progress/   actively being worked (one issue per agent)
├── closed/        done & verified (ISSUE-001, ISSUE-031)
└── templates/     bug.md · feature.md · task.md — copy to start a new issue
```

**Status = folder.** Moving a file changes its status; git history preserves everything.
Never duplicate an issue across folders. `in-progress/` keeps a `.gitkeep` so the empty
folder survives clones.

## IDs & filenames

- IDs are stable and never reused: `ISSUE-NNN`, file `NNN-slug.md` (same number).
- **Next free ID: `ISSUE-136`** (ISSUE-135 = E2E journey harness, MS-16 local leg). Check the master index below + `rg -i "keyword" issues/` before filing — no duplicates. Per-issue rows are one-liners (ISSUE-129); full closed-issue digests live in the issue files (pre-131 digest log frozen at `docs/archive/CHANGELOG.md`), and the pre-slim digest blob is retrievable at commit 41294c5.
- Closed issues keep their ID forever; re-opens move the file back to `open/`, history intact.

## Frontmatter schema (every file, no exceptions)

```yaml
---
name: "Title"
id: "ISSUE-NNN"
labels: ["epic:<slug>", "agent-ready", "production-grade", "priority:critical|high|medium|low"]
depends_on: ["ISSUE-NNN"]   # [] if none
assignees: []
milestone: "v1.0-readiness"
github: ""                  # set to "#N" only after explicit manual sync (see below)
---
```

Body sections, in order: **Overview · Current State & Identified Gap · Target Files & Path
Scope (Create / Modify / Do Not Modify) · Detailed Technical Requirements · Implementation
Constraints · Agent Self-Verification Commands · Acceptance Criteria · Context & Hints for
AI Agents.** Keep ≤ 110 lines/file.

## Filing workflow

1. Copy the right template (`templates/bug|feature|task.md`), assign the next free ID.
2. Duplicate check: grep the index + issue bodies for the topic.
3. Work: move file `open/` → `in-progress/` before the first commit.
4. Done = acceptance criteria checked + `bun run test` / `lint` / `typecheck` green +
   CHANGELOG entry → move to `closed/`.

## GitHub Issues mapping (explicit, never automatic)

- While offline / no GitHub: this tracker is the source of truth.
- When GitHub is available: **external** bug/feature reports go through the GitHub forms
  (`.github/ISSUE_TEMPLATE/`); **internal roadmap** stays here.
- Sync is **manual only**: to mirror an issue, create the GitHub issue, then set
  `github: "#N"` in this file's frontmatter (and vice-versa, link the local path in the
  GitHub issue body). Status changes are mirrored by hand — no automation is assumed.
- Never delete a local issue because a GitHub twin exists; the local file is the history.

## Epics & labels

`epic:repo-governance` (EP1) · `epic:agent-experience` (EP2) · `epic:security` (EP3) ·
`epic:data-scale` (EP4) · `epic:observability` (EP5) · `epic:product-quality` (EP6) ·
`epic:production-blockers` (EP7) · `epic:testing-qa` (EP8) · `epic:code-quality` (EP9).
Priority: `critical` = production blocker/security · `high` · `medium` · `low`.
ISSUE-030 is deliberately `high`, not `critical` (no payment/legal exposure) — conscious choice.
All issues carry `agent-ready` + `production-grade`.

## Landed

See the root `CHANGELOG.md` + the closed issue files — every closed issue is recorded there with commit
hashes. Closed issues carry full execution records in `closed/`; the master index below is
the authoritative status list (re-verified line-by-line against the folders in ISSUE-100).

## Master index

| ID | Folder | File | Title | Epic | Priority | Depends on |
|---|---|---|---|---|---|---|
| ISSUE-135 | closed | 135-e2e-journey-harness.md | Browser E2E journey harness (MS-16 local leg): pinned Playwright 1.65.1 via `bun run e2e` — 14 journeys green (AR/EN × light/dark × 390px/desktop landing matrix, differential reduced-motion, auth AR+EN, inbox triage → resolve, chat SSE AI turn); selectors = ISSUE-023 aria contract; settle windows after an OOM incident (anon 2.88GB); CI leg blocked BLK-4, 2FA out (credential law); D46 | EP2 | high | ISSUE-023, ISSUE-128 |
| ISSUE-132 | closed | 132-docs-core-consolidation-round-2.md | Docs core-consolidation round 2: root SECURITY absorbs THREAT_MODEL (§1–8 preserved), QUALITY_BASELINE +§7 observability, runbooks/ 7→1 RUNBOOKS.md, CONTRIBUTING→README (anchor kept), TASKS frozen to archive (supersedes D39 keep clause), 11 originals archived, ~50 live refs re-pointed | EP1 | medium | ISSUE-131 |
| ISSUE-134 | closed | 134-repo-slimming.md | Repo slimming — audit evidence policy: 160 bulk captures untracked (~28MB, kept on disk), /audit/*.png + inspiration/ gitignored, curated evidence (final-qa, issue-128, mission-110) stays; D28 exemption superseded; tracked 40MB → 10.9MB | EP1 | medium | — |
| ISSUE-133 | closed | 133-global-brand-transformation.md | Global brand transformation — The Living Instrument: Living Console hero (real SSE ask input), night band, product truth band, calibration motion; P1-P15 + P4-complete (V1 hero-loop, V2 59s product film, V3 feature loops, V4 9:16 cutdowns, V5 OG — all via sanctioned fallback pipeline; sources: public/film-cards.html + scripts/film/make-film.sh); approval-gated epic items live in ISSUE-107 | EP8 | high | — |
| ISSUE-131 | closed | 131-docs-core-merge-pass.md | Docs core-merge pass: CONSTITUTION absorbs DoD (§7) + honesty law (A11), THREAT_MODEL §8 embed policy, OBSERVABILITY merge, QUALITY_BASELINE consolidates 5 audit docs (appendable addenda for 127/128), single root CHANGELOG (192KB digest log frozen to archive), DECISIONS flattened + D39, 10 originals archived, ~35 live refs re-pointed | EP1 | medium | ISSUE-129 |
| ISSUE-130 | closed | 130-docs-naming-organization-pass.md | Docs naming + organization pass: 18 live docs renamed to UPPERCASE_SNAKE (git mv, case-only), docs/README.md = single docs-map index (README table slims to pointer), dead docs/issues tombstone deleted, every live path ref updated (AGENTS, README, scripts, src comments, ci.yml, perf-budgets.json, open issues, DECISIONS, state AG-1); archive/yaml/tracker excluded by contract | EP1 | medium | ISSUE-129 |
| ISSUE-129 | closed | 129-documentation-architecture-pass.md | Documentation architecture pass: truth-sync (ADR D1–D38, README, proxy wording), phantom-bug errata (ISSUE-004 ci.yml [m display artifact — byte-proven), runbook move + stub/CODEOWNERS deletes + archive index, tracker slim 106→35KB | EP1 | medium | — |
| ISSUE-128 | closed | 128-a11y-rerun-runners.md | a11y re-run: runners recreated in-repo (scripts/a11y/*.mjs, playwright+axe-core devDeps); axe 4.14 scan surfaced 7 violation classes — all fixed (13 files: kit ItemGroup/tabs/alert, lang toggles, Cells, sparks, chat palette); re-scan 0 violations light+dark all 28 surface-runs + 0 unnamed buttons; screenshots audit/issue-128/ | EP4 | medium | ISSUE-023 |
| ISSUE-127 | closed | 127-endpoint-retriage.md | Security endpoint re-triage — all 14 routes since 2026-11-13 classified (zero unauthenticated mutations; §4 addendum routes 87–100, header now 100/100); 5 unpinned routes gained retriage-pins.test.ts (+18, suite 512→530) | EP3 | high | ISSUE-012 |
| ISSUE-125 | closed | 125-knowledge-gap-mining.md | Knowledge-gap mining + R-1 review hygiene | EP6 | high | ISSUE-120 |
| ISSUE-126 | closed | 126-durable-job-queue-outbox.md | Durable job queue + transactional outbox SQLite v1 | EP7 | high | ISSUE-120, ISSUE-121 |
| ISSUE-124 | closed | 124-agent-version-rollback.md | Agent version rollback + diff UI | EP6 | high | ISSUE-120 |
| ISSUE-123 | closed | 123-analytics-truth.md | Analytics truth (upgrade-mission roadmap row 3): first-response time [strict-after rule — AI greeting never counts; SQL CTE delta… | EP6 | high | ISSUE-120 |
| ISSUE-122 | closed | 122-inbox-collaboration-v1.md | Inbox collaboration v1 — labels + priorities + assign-to-member | EP6 | high | ISSUE-120 |
| ISSUE-121 | closed | 121-ai-foundation-bm25-eval.md | AI foundation — BM25/IDF retrieval (D36: tfidf-v1 IDF-less TF-cosine → bm25-v1 Okapi BM25, raw TF vectors, reindex-migrated live DB 8/8) + retrieval… | EP6 | high | ISSUE-120 |
| ISSUE-120 | closed | 120-upgrade-mission-stage0-audit.md | Upgrade mission Stage 0 — 3 parallel read-only audit agents (AI intelligence · product capabilities · infra/security); deliverable: architecture… | EP6 | high | — |
| ISSUE-119 | closed | 119-global-positioning-closeout.md | Global positioning closeout — Hijri billing fix + Next 16 proxy rename | EP1 | medium | — |
| ISSUE-118 | closed | 118-global-positioning-pass-2.md | Global positioning pass 2 — full-site excellence across all 7 user priorities (3 parallel audit agents: copy AR/EN · pricing/trust/CRO ·… | EP6 | high | ISSUE-117 |
| ISSUE-117 | closed | 117-global-positioning-landing-polish.md | Global positioning + landing polish — world-ready, not single-market (user-directed AR brief: world-class team across… | EP6 | high | ISSUE-113 |
| ISSUE-116 | closed | 116-css-import-vendoring.md | Hotfix: vendor shadcn/tailwind.css — ISSUE-115 dep purge broke every page (user-reported blank preview; ISSUE-115 removed `shadcn` from package.json… | EP1 | critical | ISSUE-115 |
| ISSUE-115 | closed | 115-repository-excellence.md | Repository excellence — audit, remediation & handoff (user-directed; 2 parallel read-only auditors: dead-code/docs-accuracy [full import-graph, 233… | EP1 | high | — |
| ISSUE-114 | closed | 114-docs-streamline.md | Documentation audit & streamline — essential core files only (user-directed; 2 read-only auditors first: content classification + full cross-reference map). | EP1 | medium | — |
| ISSUE-113 | closed | 113-landing-pass-3-team-review.md | Landing review pass 3 (user-directed: "review with agents and continue" + "ultra short and clear in English"): 2 parallel reviewers — REV-A copy (243… | EP6 | high | ISSUE-112 |
| ISSUE-112 | closed | 112-landing-review-pass-2.md | Landing review pass 2 — 3-agent audit synthesis (user-directed: "review with agents and continue"): REV-A copy (20 findings: locale drift… | EP6 | high | ISSUE-111 |
| ISSUE-111 | closed | 111-landing-copy-visual-overhaul.md | Landing copy + visual + layout overhaul (user-directed: less writing, more visuals): planned by 3-agent team (copy lead with claim budgets — 5-min… | EP6 | high | ISSUE-108, ISSUE-109 |
| ISSUE-110 | closed | 110-saudi-first-product-completion.md | Saudi-first product completion — 9-phase plan: playground isolation (no live side effects, regression suite with [[LEAD]]/[[APPT]]/[[ESCALATE]])… | EP6 | critical | ISSUE-107, ISSUE-108, ISSUE-109 |
| ISSUE-109 | closed | 109-world-class-audit-fix.md | Full website audit, gap analysis & fix — world-class quality pass (user-directed): P0–P3 findings fixed across the marketing surface + auth view +… | EP6 | high | ISSUE-108 |
| ISSUE-108 | closed | 108-landing-redesign.md | Landing page visual redesign — competitor-informed structure/visuals (user-directed): 16-search competitor research (SaaS/AI-CS/Gulf WhatsApp… | EP6 | high | ISSUE-107 |
| ISSUE-107 | closed | 107-product-ux-journey-audit-plan.md | Product & UX/UI full-journey review: Phase 0 audit + Phase 1 fixes (A1-A20, 2 false positives disproven) + Phase 2 quick wins (bafe45c) + Phase 3 rounds 1-3 (P3-1 onboarding truth/embed-ping, P3-2 help search synonyms, P3-3 invite-email variant, P3-5 i18n glossary LAW, P3-6 a11y R2 axe 0/0 light+dark 14 surfaces) — all shipped with browser evidence; P3-4 pricing ADR carried to ISSUE-027, P3-7 test-pins deferred to next test window | EP6 | high | — |
| ISSUE-106 | closed | 106-mission-control-discoverability.md | User-reported "still not see mission control": MC was reachable only via the corner pill + hidden ⌘K item — no labeled chrome entry anywhere. | EP1 | high | ISSUE-105, ISSUE-098 |
| ISSUE-105 | closed | 105-mission-control-v2.md | Mission Control v2 (D35): Stage-0 audit (3 Explore agents — D27 system verified complete, 4 spec gaps found) + additive schema… | EP1 | high | ISSUE-098, ISSUE-099 |
| ISSUE-104 | closed | 104-public-website-redesign.md | Public website redesign — research-first (UX-RESEARCH.md + DESIGN-DECISIONS.md, archived to docs/archive/ in ISSUE-114, 2 audit agents + competitor… | EP6 | high | ISSUE-103 |
| ISSUE-103 | closed | 103-preset-nova-adoption.md | Preset radix-nova adoption (`shadcn apply bJMSkkrY`) + invariant reconciliation — nova is the new kit base; brand palette/font chain/RTL law/i18n… | EP9 | high | ISSUE-101 |
| ISSUE-102 | closed | 102-mission-stamp-exemption-route-tests.md | Mission Control hardening wave: D28 bookkeeping exemption now covers `audit/` QA evidence screenshots (screenshot-only commit 3390ed2 no longer… | EP1 | high | ISSUE-099 |
| ISSUE-100 | closed | 100-tracker-hygiene.md | Tracker hygiene executed: 33 stale folder duplicates deleted (30 open + 3 in-progress; every closed twin reality-verified against code before… | EP1 | medium | ISSUE-098 |
| ISSUE-101 | closed | 101-shadcn-full-registry-adoption.md | shadcn/ui full-registry adoption plan of record COMPLETE — B1–B3/B3b (re-land wave) + B5 sidebar kit | EP9 | high | ISSUE-044, ISSUE-053, ISSUE-055 |
| ISSUE-099 | closed | 099-mission-control-hardening.md | Mission Control hardened (D28): RELEASE LAW machine-enforced — readyForRelease requires ALL THREE (all mandatory gates pass, zero open… | EP1 | high | ISSUE-098 |
| ISSUE-098 | closed | 098-mission-control.md | Mission Control implemented end-to-end (D27): persistent repo state `mission/state.json` (11 areas / 31 milestones / 7 blockers / 11 gates… | EP1 | high | ISSUE-097 |
| ISSUE-097 | closed | 097-ai-engineering-constitution.md | AI Engineering Constitution implemented (not docs-only): `docs/CONSTITUTION.md` = 6-level precedence ladder + DISCOVER→…→DELIVER workflow with risk… | EP1 | high | — |
| ISSUE-096 | closed | 096-publish-rebuild-diagnostic.md | User re-published 16:44 — build failed in-sandbox without artifact (watchdog log). | EP4 | critical | ISSUE-094 |
| ISSUE-095 | closed | 095-inbox-three-pane-overflow.md | Measured audit of production artifact found: at 1280 the chat header min-content (376–404px: status pill + Resume AI + Resolve + avatar) overflowed… | EP6 | high | ISSUE-092, ISSUE-094 |
| ISSUE-094 | closed | 094-publish-link-500-full-chain-rca.md | "fix root cause of publish link not working (wasil.space-z.ai)": external URL = instant stable 500 on all paths (no warmup — no healthy backend… | EP4 | critical | ISSUE-071 |
| ISSUE-093 | closed | 093-inspiration-polish-wave.md | "See inspiration from web + generate designs as images to improve taste; fix all bugs; work as team": studied real dashboards/inbox references… | EP6 | high | ISSUE-092 |
| ISSUE-092 | closed | 092-registry-selection-adoption-wave.md | "Review and select the best blocks/components from the shadcn registries": CLI-verified search across @shadcn + @tailark (+originui/Trace verdicts) →… | EP6 | high | ISSUE-091 |
| ISSUE-091 | closed | 091-fullstack-ux-modernization-orchestration.md | "Modernize the ENTIRE app — every page/route/screen/workflow, team of experts": 5 parallel read-only audits → strict-ownership implementation waves (agents/inbox+chat/business/marketing by subagents; shell+data-views+widget.js+auth by orchestrator). | EP6 | high | ISSUE-090 |
| ISSUE-090 | closed | 090-e2e-ux-polish-orphans-dead-code-shadcn-sweep.md | "100% polished UX/UI end-to-end + shadcn upgrade": 3 parallel read-only audits → tsc was failing ~35 errors ALL in orphaned surfaces. | EP6 | high | ISSUE-087, ISSUE-089 |
| ISSUE-089 | closed | 089-repo-cleanup-homepage-motion-law.md | "Clean up the repo + premium homepage": 8 oversized files (684–918 ln) split into 44 modules under ISSUE-087 protocol… | EP6 | high | ISSUE-087, ISSUE-088 |
| ISSUE-088 | closed | 088-homepage-premium-header-pass.md | Homepage premium pass: scroll-reactive header — one passive rAF listener drives glass intensification (scrolled shadow), reading-progress hairline… | EP5 | high | ISSUE-087 |
| ISSUE-087 | closed | 087-repo-hygiene-split-oversized-files.md | User directive "clean up the repo, fix massive files": settings-view 1979→58-shell+6 tabs (consts co-located; key=activeOrg reset + dirty coupling… | EP6 | high | [] |
| ISSUE-086 | closed | 086-landing-demo-self-heal.md | Landing demo widget self-heal: found live (public-demo session 404 on unseeded DB — fresh sandbox/first prod boot; publish+serve flow don't seed) →… | EP6 | high | [] |
| ISSUE-085 | closed | 085-premium-registry-adoption.md | User directive "use popular free premium registries": adopted Magic UI ShimmerButton (MIT) → FinalCta via inspect-before-installing (upstream… | EP5 | medium | ISSUE-083 |
| ISSUE-084 | closed | 084-mission-final-report.md | Mission section 7 — final A–E report at docs/archive/shadcn-mission-report.md (archived ISSUE-114): A rules now governing UI work (D24/D25, styling… | EP5 | medium | ISSUE-083 |
| ISSUE-083 | closed | 083-agents-rules-internal-registry-eval.md | Mission section 6: AGENTS.md consolidation (sandbox law → today's contract: dev :3000, build banned in-sandbox, publish platform-only; registry-block… | EP5 | medium | ISSUE-082 |
| ISSUE-082 | closed | 082-remove-border-beam-artifact.md | User-reported (screenshot): @magicui border-beam renders as raw ~60px gradient square traveling the card border (hero chat + pricing popular) —… | EP5 | high | ISSUE-078 |
| ISSUE-081 | closed | 081-landing-factsband-kpi-cards.md | Landing turn 2 — FactsBand → KPI-card band: 4 facts on TILE_SURFACE grammar (registry stats pattern re-derived, registries paywalled), band… | EP5 | medium | ISSUE-080 |
| ISSUE-080 | closed | 080-premium-landing-registry-pick-hero-v2.md | Premium registry pick + hero v2: CLI v5 sweep (@reui/@shadcnblocks paywalled-401 reported, @bundui rich=PRO, @smoothui header-5 concept-only —… | EP5 | medium | ISSUE-078 |
| ISSUE-079 | closed | 079-hero-section-recreation.md | Hero recreation (section-by-section, turn 1): headline accent text-primary → .gradient-pan theme-adaptive teal sheen (paint-only, Arabic shaping… | EP5 | medium | ISSUE-078 |
| ISSUE-078 | closed | 078-shadcn-registry-landing-blocks.md | shadcn registry landing upgrade — vetted @magicui blocks via CLI search/view (animated-grid-pattern hero bg, border-beam chat mock + pricing popular… | EP5 | medium | ISSUE-077 |
| ISSUE-077 | closed | 077-landing-tile-grammar-focus.md | Landing engineering pass: TILE_SURFACE const dedupes 9 verbatim tile-surface stacks (issue file reconstructed from CHANGELOG record — work landed… | EP5 | high | ISSUE-072 |
| ISSUE-001 | closed | 001-stop-tracking-runtime-db.md | Stop tracking the runtime SQLite DB; add idempotent seed | EP1 | high | — |
| ISSUE-002 | closed | 002-conventional-commits-pr-template.md | Conventional commits + PR template | EP1 | medium | — |
| ISSUE-003 | closed | 003-issue-templates-codeowners.md | Issue templates, labels, CODEOWNERS | EP1 | medium | — |
| ISSUE-004 | closed | 004-harden-ci.md | Harden CI: branch-filter bug fixed (`branches: ain]` → `[main]` — CI never triggered on push before); workflow concurrency cancel-in-progress… | EP1 | high | ISSUE-031 |
| ISSUE-005 | closed | 005-release-flow.md | Release flow: tag-triggered release.yml (v*.*.* → Buildx build → container smoke /api/health 2xx on throwaway SQLite → GHCR push X.Y.Z/X.Y/sha →… | EP1 | medium | ISSUE-002 |
| ISSUE-006 | closed | 006-agents-md.md | AGENTS.md onboarding for autonomous agents | EP2 | high | — |
| ISSUE-007 | closed | 007-definition-of-done.md | Definition of Done + verification protocol: DoD absorbed into CONSTITUTION §7 (ISSUE-131; evidence = paste-ready command output; load-validate skip rule; D18b… | EP2 | high | — |
| ISSUE-008 | closed | 008-consolidate-docs.md | Consolidate docs/ + ADR index | EP2 | medium | ISSUE-001 |
| ISSUE-009 | closed | 009-csp-nonce-middleware.md | CSP nonce via middleware: src/middleware.ts generates a per-request nonce and builds the CSP | EP3 | high | — |
| ISSUE-010 | closed | 010-shared-rate-limiting.md | Unify rate limiting; Redis adapter via config — closed | EP3 | high | — |
| ISSUE-011 | closed | 011-security-md-dependabot.md | SECURITY.md + Dependabot | EP3 | high | — |
| ISSUE-012 | closed | 012-webhook-signature-replay-audit.md | Webhook audit + replay tolerance: endpoint triage now in QUALITY_BASELINE §4 (86 routes triaged, zero unverified mutation, raw-body rule), WhatsApp… | EP3 | critical | — |
| ISSUE-013 | closed | 013-session-auth-hardening.md | Session/auth hardening review — closed | EP3 | high | — |
| ISSUE-014 | closed | 014-postgres-migrations.md | Prisma migrations baseline + Postgres path (D41): committed sqlite+pg baselines (migrate diff --from-empty, offline), generated pg twin schema + drift gate (db:sync-pg:check), sqlite leg proven on scratch DB (deploy + zero-drift), data script dry-run 27 tables/842 rows, docker-compose pg, db:push demoted; pg deploy/copy legs executed-in-CI | EP4 | high | — |
| ISSUE-015 | closed | 015-object-storage-knowledge.md | Object storage for knowledge files (D42): storage interface local (default, ./data/storage) | s3 (zero-dep SigV4+fetch), /api/knowledge/upload with server-side 10MB/type limits + unpdf/mammoth extraction, FILE tab restored (AR+EN), delete cleans objects idempotently, migrate-storage checksum-verified; browser E2E green, s3 leg executed-in-CI | EP4 | medium | ISSUE-014 |
| ISSUE-016 | closed | 016-backup-restore-runbook.md | Backup/restore runbook + drill: scripts/backup.sh (VACUUM INTO snapshot + secret bundle + sha256 manifest, 43 ms) + restore.sh (refuse-live-DB guard… | EP4 | high | — |
| ISSUE-017 | closed | 017-multi-instance-state-audit.md | Multi-instance shared-state audit: docs/archive/multi-instance-audit.md (archived ISSUE-114; state inventory, single-instance assumptions, scale-out… | EP4 | medium | ISSUE-010 |
| ISSUE-018 | closed | 018-structured-logging-request-ids.md | Structured logging + request IDs | EP5 | high | — |
| ISSUE-019 | closed | 019-sentry-wiring-alert-policy.md | Sentry wiring + alert policy: SENTRY_RELEASE (git sha) wired server + BOTH client boundaries (error.tsx + global-error.tsx); CI sourcemap upload step… | EP5 | medium | ISSUE-018 |
| ISSUE-020 | closed | 020-health-endpoint-uptime.md | Health endpoint depth + uptime: /api/health carries checks (db liveness; deep AI check additive, off by default), probe contract now in QUALITY_BASELINE.md §7.1… | EP5 | medium | — |
| ISSUE-021 | closed | 021-production-runbooks.md | Production runbooks (5 scenarios) | EP5 | high | — |
| ISSUE-022 | closed | 022-i18n-parity-ci.md | i18n AR/EN parity CI + server messages — RE-CLOSED with real CI claim: `bun run i18n:check` wired in package.json + dedicated ci.yml step in verify… | EP6 | medium | ISSUE-004 |
| ISSUE-023 | closed | 023-accessibility-audit.md | Accessibility audit + fixes: axe 0 critical/serious on landing/dashboard/public chat, keyboard flows, focus-visible grammar, contrast both… | EP6 | high | — |
| ISSUE-024 | closed | 024-performance-budgets-ci.md | Performance budgets in CI: Next 16 Turbopack emits NO per-route size table/manifest (spec assumption dead) — honest pivot to artifact measurement… | EP6 | medium | — |
| ISSUE-025 | closed | 025-widget-embed-hardening.md | Widget embed hardening: frame-ancestors OPT-IN via EMBED_FRAME_ANCESTORS (absent by default — platform live-preview constraint, corrected in-record)… | EP6 | high | ISSUE-009 |
| ISSUE-026 | closed | 026-help-onboarding-content.md | Help center & onboarding content: 7 new FAQ articles + synonym search + step→article deep links (helpQuery) + empty-state contextual help buttons… | EP6 | medium | — |
| ISSUE-027 | closed | 027-live-saudi-psp-payments.md | Live Saudi PSP + webhook verification — provider-agnostic payments adapter (D43): PAYMENTS_PROVIDER registry (sandbox|stripe|moyasar), Stripe extracted with byte-parity (693 tests incl. signature-gate + billing-mode suites unchanged), Moyasar Saudi PSP via Invoices API + double-gated fetch-back webhooks (secret_token + API read-back, fail-closed), invoice-per-period (no native subs — renewal is a recorded future decision); test-key E2E recorded BLOCKED (no PSP creds in sandbox — never faked) | EP7 | critical | ISSUE-012 |
| ISSUE-028 | closed | 028-zatca-e-invoicing.md | ZATCA e-invoicing — both-phase groundwork under a deferred phase decision (D44): QR TLV encoder/decoder (5 fixed tags, UTF-8, fail-closed validation, 17 structural tests incl. Arabic byte-length framing), invoice field map wired to ZATCA_SELLER_* env, fail-closed Fatoora stub behind ZATCA_* slots (null when unconfigured, operations throw not-implemented); phase choice blocked on legal review, validator run blocked on offline tooling — never guessed, never faked | EP7 | critical | ISSUE-014, ISSUE-027 |
| ISSUE-029 | closed | 029-pdpl-compliance.md | PDPL compliance completion — evidence pack, not rebuild (D45): docs/data-map.md (all 27 models + file/backup stores: purpose/retention/deletion/export coverage), two map-found gaps closed (export missed Notification PII — added with declared cap; delete-all orphaned stored file objects — DB-first best-effort purge), 3 integration pins + live export round-trip (200, 288KB, 16 keys); dialogs STAY DRAFT + DPA deferred (no legal sign-off — BLK-6 recorded, never faked) | EP7 | critical | ISSUE-016 |
| ISSUE-030 | closed | 030-whatsapp-production.md | WhatsApp production package — approval is the only remaining step: simulate-vs-live gate ("live" defined once in config.ts — simulator 403s loudly before quota/pipeline when creds exist, pinned both ways), Meta app-review package ready to file (webhook config, 3 permissions + justifications, demo script, privacy URL), 5 UTILITY templates in lockstep with the engine action set (AR+EN, NOT SUBMITTED — WABA absent), UI permanently badges the simulator non-production (parity 1922/1922); HMAC webhook block byte-untouched (503 unconfigured proven live, 401-tampered suite-pinned) | EP7 | high | ISSUE-012 |
| ISSUE-031 | closed | 031-test-infrastructure-regression-suite.md | Vitest infra + tenant-isolation/security regression suite | EP8 | high | — |
| ISSUE-032 | closed | 032-type-lint-strictness.md | Restore type/lint strictness (noImplicitAny, rules) | EP9 | high | ISSUE-031 |
| ISSUE-033 | closed | 033-api-contract-openapi.md | OpenAPI contract for public/widget APIs: docs/api/public-v1.yaml + widget.yaml + README (auth schemes, error shape, SSE frames) | EP9 | medium | — |
| ISSUE-046 | closed | 046-ux-audit-leftovers.md | UX audit leftovers: items 2/4/5 delivered + browser-verified (07b1b07: sessions UI GET+DELETE /api/auth/sessions, Session.userAgent device hint… | EP6 | low | ISSUE-022 |
| ISSUE-034 | closed | 034-container-runtime-hardening.md | Container hardening + signal handlers (ADR D33): env-gated lifecycle — containers ENABLE_DRAIN=1 get SIGTERM/SIGINT drain (grace DRAIN_GRACE_MS… | EP5 | high | ISSUE-014 |
| ISSUE-035 | closed | 035-frontend-asset-hygiene.md | next/font, next/image, tailwind config fix — re-landed + closed | EP6 | medium | — |
| ISSUE-036 | open | 036-production-readiness-gate.md | Production readiness gate (final validation) — gate artifact CREATED | EP1 | critical | ISSUE-004, ISSUE-009, ISSUE-011, ISSUE-012, ISSUE-013, ISSUE-014, ISSUE-016, ISSUE-021, ISSUE-025, ISSUE-031, ISSUE-032, ISSUE-033, ISSUE-034 |
| ISSUE-037 | closed | 037-spa-view-error-boundaries.md | SPA view error boundaries | EP6 | medium | — |
| ISSUE-038 | closed | 038-billing-period-daily-reset-bug.md | Billing period is DAY-granular — monthly caps reset daily (found by ISSUE-031 suite) | EP6 | high | — |
| ISSUE-039 | closed | 039-mapped-ipv6-ssrf-bypass.md | SSRF blocklist bypass via IPv4-mapped IPv6 hex literals (found by ISSUE-031 suite) | EP3 | high | — |
| ISSUE-047 | closed | 047-shadcn-polish-wave-agent-avatar-input.md | shadcn polish wave: kit refresh (10 comps), avatar gradient redesign, destructive user menu, wizard RadioGroup/Alert, Input sweep | EP9 | high | ISSUE-040, ISSUE-041 |
| ISSUE-048 | closed | 048-auth-ux-brand-logo.md | Auth UX review + shared BrandMark (platform logo at 8 surfaces) + CreateOrgPanel polish | EP6 | high | ISSUE-047 |
| ISSUE-049 | closed | 049-wasil-brand-restore-cache-proof.md | Restore Wasil brand after rollback: inline-SVG BrandMark (cache-proof) + file-convention favicon, zero /logo.svg fetches | EP9 | high | ISSUE-048 |
| ISSUE-050 | closed | 050-auth-dedicated-page.md | Expert review → dedicated /login page (dialog retired): provider reuse, CTA intents, legacy deep-link shim, token refresh-resilience, 2FA error… | EP9 | high | ISSUE-048, ISSUE-049 |
| ISSUE-051 | closed | 051-brandmark-hydration-stable-id.md | Fix BrandMark hydration mismatch (useId skew → static gradient id), route loading.tsx shows the real mark, delete poisoned /logo.svg path (now 404s) | EP9 | critical | ISSUE-049 |
| ISSUE-052 | closed | 052-user-avatar-best-practices.md | User avatar best-practice review: AR "ال" initials fix (عر not عا), grapheme/email-safe derivation, size-scaled typography (numeric size prop), root… | EP9 | medium | ISSUE-047, ISSUE-049 |
| ISSUE-053 | closed | 053-avatar-user-menu-best-practices.md | Avatar & menu: registry audit (kit ahead via RTL fixes), keyboard sign-out fix (onClick→onSelect), named aria-label, rotating chevron, ADMIN-gated… | EP9 | high | ISSUE-052, ISSUE-047 |
| ISSUE-054 | closed | 054-user-menu-redesign.md | User-menu redesign per user feedback: deduplicate links (Help/Settings live only in sidebar), minimal identity header (drop role/staff/org details)… | EP9 | medium | ISSUE-053, ISSUE-052 |
| ISSUE-055 | closed | 055-avatar-only-trigger.md | Trigger comparison → avatar-only (shadcn dashboard-01 user-nav pattern; drop name + chevron): size-10 ghost halo, data-state=open feedback, title… | EP9 | medium | ISSUE-054, ISSUE-052 |
| ISSUE-056 | closed | 056-design-system-audit.md | Design-system audit (QA + design agents, 44 findings): wave-1 fixes — missing errorDesc dict key, /login hydration via server searchParams, Toaster… | EP9 | high | ISSUE-055, ISSUE-052 |
| ISSUE-057 | closed | 057-error-callout-system.md | Error & callout system: one destructive recipe, Alert info/warning/success variants, 6 query-error shapes → ErrRetry rule | EP9 | high | ISSUE-056 |
| ISSUE-058 | closed | 058-focus-ring-grammar.md | One focus-ring recipe (ring-[3px] ring-ring/50) across kit/app/auth + kit Tabs port | EP9 | high | ISSUE-056 |
| ISSUE-059 | closed | 059-shared-controls.md | Extract FilterChips / IconChip / SearchField to ui-bits; retire 4 chip scales, 5 search geometries (closed/059-shadcn-full-registry-adoption.md is a… | EP9 | high | ISSUE-056 |
| ISSUE-060 | closed | 060-surface-rhythm.md | Card scale (padding/radius), /help route ↔ help-view unification, platform-view skeleton loading | EP9 | medium | ISSUE-056 |
| ISSUE-061 | closed | 061-toast-chrome-kit-policy.md | Toast-tone policy, chat share-page chrome tokens, orphan-kit adopt-or-prune ADR, touch targets, agents-card a11y | EP9 | medium | ISSUE-056 |
| ISSUE-062 | closed | 062-production-readiness-audit.md | Production-readiness audit (4 parallel auditors): 45 findings all dispositioned — SEC-1 invite hash-at-rest, PERF-1 RAG vector cache, analytics… | EP9 | high | ISSUE-056, ISSUE-055 |
| ISSUE-063 | closed | 063-production-readiness-audit-r2.md | Production-readiness audit R2 (5 parallel auditors, 44 findings): delivery-time SSRF guardedPublicFetch, 5 schema indexes/uniques + contact dedupe… | EP9 | high | ISSUE-056, ISSUE-062 |
| ISSUE-064 | closed | 064-production-readiness-audit-r3.md | Production-readiness audit R3 (5 parallel auditors, cross-team challenge): per-agent RAG cache key (+pin), Switch RTL mirror, Stripe stale-event… | EP9 | high | ISSUE-056, ISSUE-063 |
| ISSUE-076 | closed | 076-agent-wizard-field-grammar.md | D24 Field grammar batch 2 — agent creation wizard (13 label-control stacks → Field/FieldLabel, hints → FieldDescription text-xs, tone Select… | EP5 | high | ISSUE-072 |
| ISSUE-073 | closed | 073-auth-field-grammar.md | Auth forms migrate to Field grammar (D24 opportunistic pass — landing funnel): FieldGroup/Field/FieldLabel/FieldError on auth-panel forms, native… | EP6 | medium | ISSUE-072 |
| ISSUE-074 | closed | 074-settings-security-field-grammar.md | Settings security cluster migrates to Field grammar (D24 opportunistic pass #2): password/2FA security cluster keeps submitPassword contract + FN-3… | EP6 | medium | ISSUE-073 |
| ISSUE-075 | closed | 075-landing-shadcn-primitives-and-publish-demo-revival.md | Landing adopts shadcn Badge/Separator primitives + publish chain verified live + demo seed self-collision fixed (frozen contracts: health keys, SSE… | EP6 | high | ISSUE-072, ISSUE-071 |
| ISSUE-072 | closed | 072-shadcn-ui-engineering-system.md | shadcn UI engineering system: audit via official skill + CLI (already 0 physical classes/semantic tokens clean/33 dialogs titled/state trio uniform)… | EP5 | high | — |
| ISSUE-071 | closed | 071-publish-always-works-production-serving.md | Publish always works: root-caused the public link's permanent 500 to three stacked failures — (1) publish build OOM beside the 1.8GB dev server… | EP5 | critical | ISSUE-068 |
| ISSUE-070 | closed | 070-landing-ssr-seo-jsonld.md | Landing SSR (was ssr:false SPA shell — crawlers indexed zero content): page.tsx branches on wasil_session cookie → LandingRoot server-renders the… | EP5 | high | ISSUE-069 |
| ISSUE-069 | closed | 069-landing-competitive-upgrade-saudi-templates.md | Landing competitive upgrade (Chatbase gap analysis): honest category-level Comparison section (Arabic-first, SAR flat pricing, WhatsApp day one… | EP5 | high | — |
| ISSUE-068 | closed | 068-publish-oom-watchdog-standdown.md | Publish pipeline OOM: platform build.sh ran beside live dev → kernel OOM killed the build twice (empty /tmp/build_fullstack_* dirs, dmesg pid 6041) →… | EP5 | critical | ISSUE-067 |
| ISSUE-067 | closed | 067-preview-self-arming-watchdog.md | Preview outage fix: sandbox recycle lost the watchdog → next-server ballooned to 2GB anon (preview hung); watchdog self-arms via package.json dev… | EP5 | high | ISSUE-062 |
| ISSUE-066 | closed | 066-production-readiness-audit-r5.md | Production-readiness audit R5 (3 auditors + independent verifier, ponytail mode): F-17 peer-admin guard on membership DELETE (+2 pins), chat-engine… | EP9 | high | ISSUE-064, ISSUE-065 |
| ISSUE-065 | closed | 065-production-readiness-audit-r4-rtl.md | Production-readiness audit R4 (RTL & Arabic completeness; 3 auditors + independent verifier): OTP placeholder Arabic-joining fix, Western-digit dict… | EP9 | high | ISSUE-063, ISSUE-064 |
| ISSUE-040 | closed | 040-refresh-shadcn-kit-primitives.md | Refresh shadcn kit to current registry; add Field/InputGroup/Spinner/Empty/Item/Kbd | EP6 | high | — |
| ISSUE-041 | closed | 041-retire-ui-bits-hand-rolled.md | Retire hand-rolled ui-bits layer in favor of shadcn primitives | EP9 | high | ISSUE-040 |
| ISSUE-042 | closed | 042-consolidate-toast-sonner.md | Consolidate toast to sonner (radix-base standard) | EP9 | medium | ISSUE-041 |
| ISSUE-043 | closed | 043-adopt-idle-kit-components.md | Adopt idle shadcn kit where it accelerates features (Chart, ScrollArea, ToggleGroup, Calendar, Pagination) | EP6 | medium | ISSUE-041 |
| ISSUE-044 | closed | 044-chat-primitives-migration.md | Migrate chat surfaces to shadcn chat primitives (MessageScroller/Bubble/Trace) | EP6 | high | ISSUE-041, ISSUE-043 |
| ISSUE-045 | closed | 045-styling-rule-sweep.md | Styling rule sweep: space-*→gap, dark:→semantic tokens, animate-pulse→Skeleton | EP9 | low | ISSUE-041, ISSUE-042, ISSUE-043 |

## Execution waves (dependency-safe; within a wave = parallel-safe unless noted)

| Wave | Issues | Notes |
|---|---|---|
| 0 — shadcn/ui epic (skill-driven) | 040 → 041 → {042, 043} → 044 → 045 | Sequential spine 040→041; 042/043 parallel-safe after 041 (different files); 044 last structural; 045 final sweep. Verify each with test/lint/typecheck + browser spot-check. |
| 1 — foundations (docs/process/tests) | 002, 003, 006, 007, 011, 016, 020, 021, 022, 023, 031, 032, 033 | All parallel-safe; 032 after 031 (same wave). 023 touches many view files — run solo or coordinate. |
| 2 — security & CI core | 004 (after 031), 005 (after 002), 008 (after 001), 010, 012, 013, 014, 018, 024, 035, 038, 039 | Conflicts: 010 & 014 & 013 all touch `src/lib/server/*` — parallel-safe (different files), coordinate on `config.ts` (010). 038 touches `usage.ts` only; 039 touches `ingest.ts` only — both parallel-safe and unblock nothing. |
| 3 — scale, embed & resilience | 009, 015 (after 014), 017 (after 010), 025 (after 009), 026, 034 (after 014), 037 | 009 → 025 (both touch CSP config). 037 touches `app-shell.tsx` only — parallel-safe. |
| 4 — external prerequisites | 027 (after 012), 028 (after 027), 029 (after 016), 030 (after 012) | Blocked on credentials/legal; prepare code behind flags. |
| 5 — gate | 036 | Runs last; re-validates everything. |

## Agent contract

1. Read the issue; the do-not-regress invariants below are binding.
2. Check `depends_on`; if open, stop and report.
3. Inspect existing files before modifying; extend, never rebuild working functionality.
4. Obey **Do Not Modify** scopes; keep diffs minimal.
5. Verification in sandbox: `bun run lint`, `bun run typecheck`, `bun run test`,
   targeted browser checks. **Never `next build` beside the dev server** (D18b) — build
   verification happens in CI (ISSUE-004). Use `scripts/load-validate.sh` for memory/hot-path changes.
6. Never bypass failing checks, disable security controls, or claim done without running the
   issue's self-verification commands and pasting output.
7. Update the issue's checkboxes in the PR description; link evidence.
8. Shared files: `docs/DECISIONS.md` (canonical location) — aim ADR entries there.
   `.env.example` (010, 014, 015, 018, 019, 020, 027, 030, 034) and `ci.yml` (004 owns; 019,
   022, 024 add) are multi-issue files — coordinate, one edit wins.

## Mission Control protocol (ISSUE-098 / D27)

- `mission/state.json` is the persistent product-delivery source of truth (not
  conversation memory). Milestones/blocks/gates update **when work lands**, not from
  memory: after closing/reopening an issue that maps to a milestone, edit the
  milestone status/evidence (status vocabulary + evidence schema in
  `src/lib/mission/schema.ts`), then run `bun run mission:reconcile`.
- Evidence is mandatory for any `verified` claim: test file, ADR, commit pin, or
  issue ref. No evidence → `implemented`, never `verified`. Unknown ≠ passed.
- Reconcile cross-checks tracker refs + commit pins and flags drift; `--with-tests`
  runs the regression suite and demotes verified→implemented when it fails
  (auto-reopen of previously verified work).
- Human approval gates for production release live in `docs/CONSTITUTION.md` §4 —
  GATE failures block release by law, not by dashboard color.

## Do-not-regress invariants (binding on every issue)

- CSRF same-origin proof enforced inside `requireAuth/requireUser/requirePlatformAdmin`
  (`guard.ts`) — never add routes that bypass the guard (D15).
- Org scoping: orgId resolved server-side from the session only — never trust client-supplied
  orgId.
- Webhook HMAC verification fail-closed (`webhooks/whatsapp`) — keep fail-closed semantics.
- SSE pipeline disconnect-safe with localized error frames (`chat-engine.ts`).
- Quota reserve → settle → release (D16); failed turns never bill.
- Chat directive tokens `[[LEAD]] [[APPT]] [[ESCALATE]]` drive the handoff contract — never
  rename or scrub from persisted rows.
- Regression suite stays green: `bun run test`; extend pins when changing auth/tenancy/quota/
  SSRF/webhook behavior.
- i18n dict discipline: keys never renamed; AR + EN in sync (`src/lib/i18n/dicts/`).

## Residual risks (carry into execution)

- Redis limiter under real load is UNVERIFIED — exercised by ISSUE-010 verification.
- Docker runtime hardening (ISSUE-034) is verifiable only in CI/local-docker, not this sandbox.
- OpenAPI (ISSUE-033) will drift unless regenerated on route changes — mitigate via a CI check in ISSUE-004.
- Postgres migration (ISSUE-014 CLOSED): the pg deploy + sqlite→pg data-copy legs still need a real staging/CI run beyond compose (sandbox has no Docker) — the compose file + scripts are ready.
- Backlog completion ≠ production readiness — the gate is ISSUE-036.
