# Changelog — Wasil AI (واصل AI)

All notable changes per review round (newest first). Format loosely follows
[Keep a Changelog](https://keepachangelog.com). Full round-by-round history:
`docs/archive/PROGRESS-rounds-1-10.md`. Decisions: `DECISIONS.md` · Product scope:
`TASKS.md` · Roadmap: `issues/`.

## Current status (2026-11-06)

- Core platform complete & verified: auth/tenancy, agent builder, knowledge+RAG, widget,
  inbox+handoff, WhatsApp sandbox pipeline, leads/appointments, analytics, billing sandbox.
- Automated regression suite landed (ISSUE-031): **138 tests green** via `bun run test`
  (tenant-isolation & security pins; commits `73c0846` + hardening `4846ad2`).
- **Known open bug:** knowledge file upload — client posts to `/api/knowledge/upload`
  (`src/lib/api.ts:323`) but the route is absent from the tree → 404. Fix scoped in ISSUE-015.
- Production-readiness roadmap: 36 agent-ready issues in `issues/` (gate = ISSUE-036).
  Externally blocked: live WhatsApp (Meta), Saudi PSP, ZATCA, native shells.

## Changelog (one entry per review round; newest first)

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

### Round 10
- Production 500 root-caused (env-only): `AUTH_SECRET` auto-generated + persisted
  beside the DB, `APP_URL` gated on email config (D19). OOM defense tuned by measurement
  (512MB Turbopack / 768MB heap / 1.72GB anon guard @15s, D18a). Full load validation green
  (0 failures, 0 kernel kills, 8min sampling).

### Round 9
- Widget rating hydration + double-rating fix; Select checkmark overlap (RTL+LTR);
  last RTL physical-class leak; dev-server OOM root-cause + watchdog v3 (D18); docs aligned to stack.

### Round 8
- Restored missing `/api/knowledge/upload` route (later dropped from the tree —
  see Current status); CSRF same-origin proof for bodyless cookie POSTs (D15); widget session
  token hash-at-rest + echo-verify handshake (D14); quota reserve→settle→release (D16); URL sync
  for views; settings dirty-guard; 17 more UI/a11y fixes.

### Round 7
- Session tokens hashed at rest; widget capability token redesign (256-bit server
  token, POST polling); WhatsApp tenant routing by indexed `phoneNumberId` (no newest-org fallback);
  hot-path indexes; widget SSE error localization.

### Round 6
- Visitor messages persisted before human-handling guard; per-conversation turn
  serialization; in-flight turns respect takeover/pause; single directive scrubber for stream+persist;
  bounded URL ingestion; complete PDPL export; 26 more fixes.

### Round 5
- Org-wide knowledge sources (`agentId:null`) reachable; public widget route
  rate-limits before body parse (bounded reader); AI provider timeouts (total+idle); visitor
  reply poll endpoint (staff replies reach widget <5s); role-aware overview.

### Round 4
- WhatsApp GET verify across all orgs; file-upload route first ship; demo seed
  quota-enforced; typed agent `actions`/`widgetConfig` schemas; invite `@@unique([orgId,email])`;
  inbox draft-leak fixes.

### Round 3
- Invite deep-links fixed (email-bound); PDPL export payload; widget CORS + absolute
  API base; body-size caps everywhere; timing-safe HMAC; playground quota + agent binding; WCAG AA
  token contrast pass.

### Round 2
- WhatsApp webhook actually executes turns (P0: async generator never drained);
  engine-level quota guard (org + per-agent caps); SSRF redirect re-validation + DNS checks;
  cross-tenant webhook routing fix; providerMessageId idempotency.

### Round 1
- Dual-mode sessions (bearer + SameSite=None cookie) for embedded contexts;
  first-org creation unblocked (requireUser); clientIp spoofing closed; widget zombie-launcher fix.

## Verification (standing)

| Check | Command | Status |
|---|---|---|
| Tests | `bun run test` | 138 passed, 2 todo |
| Types | `bun run typecheck` | 0 errors |
| Lint | `bun run lint` | 0 errors, 1 benign warning |
| Load/memory | `scripts/load-validate.sh` | 0 failed requests, 0 OOM kills, anon 1.44–1.57GB |
| Browser E2E | manual rounds 1–10 + golden path | green (see archive) |
