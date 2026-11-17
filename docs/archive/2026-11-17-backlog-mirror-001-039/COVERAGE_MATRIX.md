# COVERAGE_MATRIX.md — every applicable domain → status → gap → issue (or justified exclusion)

Legend: `I` IMPLEMENTED · `P` PARTIAL · `B` BROKEN · `M` MISSING · `U` UNVERIFIED · `N/A` excluded.
Issue IDs: `ISSUE-001`…`ISSUE-039` (file `docs/issues/NNN-*.md`).

| Domain | Status | Identified gaps (evidence) | Issues | Exclusion rationale |
|---|---|---|---|---|
| Repository Governance & Engineering Standards | P | Older bare-UUID commits; artifact tracking resolved (ISSUE-001 landed 2026-11-06); no CONTRIBUTING/PR template/labels/CODEOWNERS; no release flow | 001 (landed), 002, 003, 005, 008, 036 | — |
| AI Agent Instructions & Autonomous Workflows | P | No AGENTS.md; sandbox memory law implicit; backlog schema pre-upgrade; no DoD | 006, 007, 008 | — |
| Architecture, Modularity & Design System | I | None material (guard matrix mirrored, SPA shell, tokens) | — | shadcn/ui is the design system; a11y/consistency issues (023) cover drift |
| Code Quality, Tooling & Developer Experience | P | ~25 ESLint safety rules off (`eslint.config.mjs:10-44`); `noImplicitAny:false` (`tsconfig.json:13`); inert tailwind content globs | 032, 035 | — |
| Testing Strategy & Quality Assurance | P | **ISSUE-031 landed** (vitest, 138 tests — tenant-isolation/security pins); remaining: CI wiring, cookie-session path, rate-limit 429 pin, browser E2E automation | 031, 004 | — |
| CI/CD, Deployment & Release Automation | P | No cache/concurrency/artifacts/test job (`ci.yml`); Bun unpinned (`latest`; no `engines`/`packageManager`); no release workflow/changelog; deploy proven but unpolished | 004, 005, 033 | — |
| Security, Secrets & Supply-Chain Integrity | I core / P edges | CSP `unsafe-inline` (no middleware); bearer fallback (`auth.ts:143-157`); rate-limit module split + `REDIS_URL` bypass (`ratelimit-async.ts:144`); no SECURITY.md/Dependabot; webhook replay tolerance untested; SSRF mapped-IPv6 bypass (pinned by suite, `ingest.ts:227`) | 009, 010, 011, 012, 013, 039 | — |
| Observability, Logging & Error Handling | P | console-only (30 sites), no request IDs, Sentry inert, no signal handlers; no per-view error boundary (SPA view crash blanks the whole shell, `app-shell.tsx:725-740`) | 018, 019, 020, 034, 037 | — |
| Documentation, API Specs & Developer Onboarding | P | No OpenAPI/contract for `/api/v1/messages` + widget API; help content thin; root docs reorganized + CHANGELOG/archive introduced (2026-11-06) — `docs/` consolidation behind stubs still planned | 033, 026, 008 | — |
| Infrastructure, Containers & Environment | P | Dockerfile root user, no HEALTHCHECK, boot-time `db push --accept-data-loss` (`Dockerfile:31`); .env.example present (fixed) | 034 | Caddyfile = sandbox gateway only (N/A externally) |
| Database, Data Integrity & Migration Mgmt | P | `db push` only, no migrations; JSON-as-String; multi-instance state unverified; knowledge file upload BROKEN (client `api.ts:319-333` posts multipart to nonexistent route) | 014, 015, 016, 017 | — |
| Performance, Scalability & Optimization | P | No next/image / next/font; minimal memoization; in-memory default limits; budgets unmeasured | 024, 035, 010 | Vector DB excluded — TF-IDF grounding by design (D3) |
| Accessibility, UX & Design Consistency | P | No `:focus-visible` rule in globals.css (only global outline-ring, `:144`); axe/keyboard walkthrough never run; 3 stock shadcn files keep physical pl/pr props | 023 | — |
| Reliability, Backup & Disaster Recovery | P | No backups/restore drill/RPO-RTO; no SIGTERM handlers; watchdog covers dev-sandbox only | 016, 034 | — |
| Privacy, Compliance & Data Governance | P | Legal dialogs DRAFT; ZATCA/PSP/WhatsApp externally blocked; PDPL evidence incomplete | 027, 028, 029, 030 | — |
| Technical Debt & Feature Improvements | P | Tracked artifacts resolved (001 landed); Tailwind v3 config deleted; module split ratelimit; UUID history; dead deps (`react-hook-form`, `ui/form.tsx`); billing-period DAY-granularity bug (monthly caps reset daily, pinned by suite) | 032, 035, 002, 038 | — |
| Integration, Production Readiness & Final Validation | P | No readiness gate/checklist; external prerequisites open | 036, 027–030 | Native shells excluded (no toolchain/store accounts) |

## Gap → issue completeness check
Every non-excluded gap above maps to ≥1 issue; exclusions carry rationale (also in REPOSITORY_ASSESSMENT.md). Duplicate check: 010 absorbs ratelimit unification + REDIS_URL bypass; 022 absorbs server-message i18n scope; 012 reframed as audit+replay (verification already exists — do not rebuild).

## UNVERIFIED items (need runtime proof before/at execution)
- Redis path under load (`ratelimit-async.ts` breaker) — exercised in 010 verification.
- Stripe webhook end-to-end with live signatures — gated by 027 test keys.
- Docker image runtime boot outside sandbox — 034 verification (CI or local docker).
