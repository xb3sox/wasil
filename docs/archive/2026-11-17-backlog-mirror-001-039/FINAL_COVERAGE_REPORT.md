# FINAL_COVERAGE_REPORT.md — post-generation validation

## What was produced
- **37 agent-ready issues** (`ISSUE-001`…`ISSUE-037`) in `docs/issues/NNN-*.md`, upgraded/created from the evidence base.
- **Master index** `README.md` (schema, epics, index, 5 execution waves, agent contract).
- **`REPOSITORY_ASSESSMENT.md`** — 17-domain status table with file:line evidence, do-not-regress list, 6 justified exclusions.
- **`COVERAGE_MATRIX.md`** — every domain → status → gap → issue (or exclusion).

## Machine validation (run on the committed tree)
- Front matter: 37/37 parse, all 6 keys present, IDs unique and filename-consistent.
- Dependencies: all `depends_on` resolve; no self-deps; **no cycles** (DFS from ISSUE-036).
- Structure: 37/37 contain all 8 required sections in order; all ≤ 110 lines (wc).
- Index ↔ files: 37/37 rows match actual filenames, titles, and dependency cells; zero unmatched files.
- Cited-path spot check: `scripts/load-validate.sh`, `scripts/dev-watchdog.sh`, `src/lib/api.ts`,
  `src/components/app/app-shell.tsx`, `src/lib/server/demo.ts`, `public/widget.js`, `src/app/error.tsx` all exist.

## Evidence corrections made during generation (vs. pre-upgrade backlog)
1. **ISSUE-012 reframed**: webhook signature verification already implemented and verified (Stripe `constructEventAsync` `billing/webhook:71-74`; WhatsApp HMAC + `timingSafeEqual`, fail-closed, tamper→**401** not 403). Scope is now audit table + replay tolerance + regression tests.
2. **ISSUE-010 reframed**: Redis-backed limiter partially exists (`ratelimit-async.ts` with breaker); gap is unification + `REDIS_URL` direct-read bypass (`:144`) of `config.ts`.
3. **ISSUE-015 premise corrected**: knowledge content is chunked **in the DB** (no raw files on server); real gap = client posts to **nonexistent `/api/knowledge/upload`** (`src/lib/api.ts:323`) — completing that route via a storage interface.
4. **ISSUE-013 scope tightened**: revocation on password change and 2FA toggle **already exists** (`invalidateOtherSessions`, `api/auth/password/route.ts:39`, `api/auth/2fa/route.ts:55,65`) — the real gaps are (a) no revocation on role demotion / ownership transfer and (b) an explicit decision on the unbounded localStorage bearer fallback (`wasil_token`, `src/lib/api.ts:26,49-57`).
5. **ISSUE-035 fact**: `tailwind.config.ts` content globs point at non-existent dirs and no `@config` directive exists — fix-or-delete decision required.
6. **ci.yml trigger is valid** (`branches: [main]`) — earlier "broken YAML" was a read truncation; CI gaps are cache/concurrency/artifacts/test job (ISSUE-004).

## Consistency pass (post-generation audit re-verification)
An independent discovery re-audit (4 parallel agents: repo/CI, backend/security/data,
frontend/i18n/a11y, backlog corpus) surfaced 12 findings (C1–C12); all resolved here:
- **C1** index↔frontmatter `depends_on` drift (008, 032) — rows corrected.
- **C2** wave-table invariant break (025 was in wave 2 but depends on wave-3's 009) — 025 moved to wave 3; 032-after-031 ordering note added to wave 1.
- **C3** 3 title drifts between index and frontmatter (001, 020, 025) — aligned.
- **C4** stale "30 issues" references — updated to 36 (now 37).
- **C5** route-count drift (~80 vs 85) — assessment now says **85 API route files**.
- **C6** this report's correction #4 overstated the 013 gap — reworded above.
- **C7** line-limit standard drift (≤110 vs ≤115) — standardized at **≤110 (wc)**, enforced by the validator.
- **C8** missing dependency declarations — 028 now declares `ISSUE-014`; 036's `depends_on` extended to match its own checklist (adds 009, 011, 025, 032, 033).
- **C9** shared-file collision surface — new agent-contract point 8 (`.env.example`, `ci.yml` coordination; post-008 `DECISIONS.md` path).
- **C11** 030 priority (`high` vs `critical`) — documented as a conscious choice in the index.

Fresh evidence folded into issues/assessment (all re-verified in-tree):
- **Knowledge file upload is BROKEN today**: client posts multipart to the nonexistent `POST /api/knowledge/upload` (`src/lib/api.ts:319-333`) → 404; `ingest.ts:128 extractFromFile` (PDF/DOCX) is unreachable. ISSUE-015's scope already creates the route — status corrected to BROKEN in assessment/matrix.
- Toolchain unpinned (no `engines`/`packageManager`; CI `bun-version: latest`) → ISSUE-004; `.dockerignore` absent → ISSUE-034; dead form stack (`react-hook-form`, `ui/form.tsx` — zero app usages) → ISSUE-035; other tracked runtime artifacts (`upload/`×9, `agent-ctx/`×6, `.zscripts/dev.pid`) → ISSUE-001 scope widened.
- a11y counts corrected (aria×440, role×55, sr-only×26; 57 `:focus-visible` in components, none in `globals.css`) → ISSUE-023 + assessment domain 13.
- **One net-new gap found → ISSUE-037 (SPA view error boundaries)**: no boundary between `app-shell.tsx:725-740` and mounted views — a render crash in any view blanks the whole shell. EP6, medium, wave 3.

## Coverage vs. domain checklist
All 17 applicable domains assessed (see COVERAGE_MATRIX); every non-excluded gap maps to ≥1 issue. Exclusions with rationale: native mobile shells, microservices/k8s, tRPC/GraphQL, vector DB, hard Redis dependency, server i18n framework.

## Status honesty (per instructions)
- **Assessment coverage:** complete (17/17 domains, evidence-based, re-audited post-generation).
- **Planned implementation coverage:** 37 issues planned, dependency-ordered in 5 waves; waves 1–3 are actionable now; wave 4 (027–030) blocked on external credentials/legal.
- **Verified implementation status:** the app's core (auth, tenancy, chat+SSE, payments sandbox, widget) is verified working via manual E2E rounds + load harness — and an automated regression suite now pins 139 tenant-isolation/security behaviors (ISSUE-031 landed; run `bun run test`); the knowledge file-upload path is BROKEN until ISSUE-015, and issues 027–030 + 036 remain open. Backlog completion ≠ production readiness; the gate is ISSUE-036.

## Residual risks / uncertainties
- Redis limiter under real load is UNVERIFIED (exercised by ISSUE-010 verification).
- Docker runtime hardening (ISSUE-034) verifiable only in CI/local-docker, not this sandbox.
- OpenAPI (033) will drift unless regenerated when routes change — mitigate via CI check in ISSUE-004 scope note.
- Postgres migration (014) needs a real staging environment to validate beyond compose.

## Addenda (post-report net-new gaps, found by the ISSUE-031 suite)
The regression suite's first run — its intended purpose — surfaced two
verified gaps, filed as ISSUE-038 and ISSUE-039 (indexed in README.md, wave 2):
- **ISSUE-038 (EP6, high)** — `currentPeriodStart` (usage.ts:10-18) is
  DAY-granular despite its "billing month" docstring (en-CA `{year, month,
  day}` → `YYYY-MM-DD`): monthly plan caps reset daily (~30× overage).
  Pinned as-implemented in `tests/unit/usage-period.test.ts`.
- **ISSUE-039 (EP3, high)** — `assertSafeWebhookUrl` (ingest.ts:227) is
  bypassed by IPv4-mapped IPv6 hex literals (`[::ffff:10.0.0.1]` canonicalizes
  to `[::ffff:a00:1]`; the mapped-IPv4 dotted-quad regex never matches).
  Pinned as a known gap in `tests/integration/ssrf.test.ts`.
Issue count is now 39.
