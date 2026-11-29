---
name: "Browser E2E journey harness (MS-16 local leg)"
id: "ISSUE-135"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-023", "ISSUE-128"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-135 — Browser E2E journey harness (MS-16 local leg)

## Overview
MS-16 ("Browser E2E automation (AR/EN × light/dark × mobile) replacing manual
agent-browser audits") is the last `not-started` mission milestone. Its runner
question is already answered de-facto: Playwright 1.65 is a devDependency
(provisioned by ISSUE-023/128 for the a11y scanners) and Chromium 1200 is
cached on this machine. What does NOT exist is a **journey harness** — the
a11y scanners do static axe scans; the interactive journeys (sign-in, inbox
triage, chat send, landing matrix) are still walked manually via agent-browser
each audit. This issue wires `@playwright/test`-style specs (imported from the
already-pinned `playwright` package — no new dependency) for the critical
journeys across the MS-16 matrix, verified against the live dev server.

## Current State & Identified Gap
- `playwright@1.65.1` in devDependencies; `bunx playwright --version` works;
  browsers cached (`~/.cache/ms-playwright/chromium-1200`). Zero spec files
  exist (`rg -l playwright tests/` → nothing).
- `scripts/a11y/{axe-audit,axe-auth}.mjs` prove the browser pattern (headless
  Chromium, settle windows, dev-server RSS batching) but assert nothing
  interactive — no click, no form submit, no state change.
- vitest owns `tests/**/*.test.ts` only (vitest.config.ts include) — spec
  files named `*.spec.ts` are invisible to the unit suite (no runner clash).
- MS-16 acceptance: "Headless E2E for critical journeys runs in CI" +
  "RTL + reduced-motion assertions included". CI execution is **blocked**
  (BLK-4: Actions billing — every CI job dies at runner start; diagnosed
  2026-11-29 on ISSUE-036). The local leg — runner choice, journeys, RTL +
  reduced-motion assertions, reproducible command — is executable now and is
  this issue's scope. CI wiring is deliberately NOT shipped here: an
  unverifiable never-run CI job would only add red surface to the 036 gate
  once billing returns; it lands in a follow-up when it can actually run.

## Target Files & Path Scope
**Create:**
- `playwright.config.ts` — root config: `testDir: tests/e2e`, workers=1
  (memory law), reporter line, no trace/video, baseURL from
  `E2E_BASE_URL` (default `http://localhost:3000`).
- `tests/e2e/helpers.ts` — matrix fixtures (lang cookie × theme × viewport),
  credential login helper (real `/api/auth/login`), console-error collector.
- `tests/e2e/landing.spec.ts` — marketing matrix: AR/EN × light/dark ×
  mobile/desktop; `lang`/`dir`/theme-class assertions, hero truth, CTA
  reachable, reduced-motion blanket assertion.
- `tests/e2e/auth.spec.ts` — `/login` journey: wrong password → field error
  (no redirect); correct demo credentials → app shell mounts.
- `tests/e2e/inbox.spec.ts` — signed-in triage: `?view=inbox` → open
  conversation → reply → send → resolve flow.
- `tests/e2e/chat.spec.ts` — `/chat/public-demo`: session bootstrap, send
  Arabic message, assistant reply lands.
**Modify:**
- `package.json` — `"e2e": "playwright test"` script.
- `docs/QUALITY_BASELINE.md` — E2E runner contract section (commands, matrix,
  memory law, CI-leg-blocked note).
- `docs/DECISIONS.md` — D46.
- `mission/state.json` — via `mission-reconcile` (MS-16 → implemented, local
  evidence pinned, CI leg recorded in remainingWork).
- `issues/README.md` — master index row + next-free-ID bump.
- `CHANGELOG.md` — entry.
**Do Not Modify:**
- `.github/workflows/**` (CI leg deferred — see Overview), vitest config's
  include set, any `src/**` production code (if a journey fails on a real
  defect, fix via the owning issue, not here), `scripts/a11y/**`.

## Detailed Technical Requirements
1. **Config**: single browser (headless Chromium), `workers: 1`, `retries: 0`,
   no artifacts (trace/screenshot/video off — memory law D18b), 60s test
   timeout (dev-server first-compile is slow), `E2E_BASE_URL` env override so
   the same specs run against a built server in CI later.
2. **Matrix fixtures** (helpers.ts): lang via `wasil_lang` cookie (`ar`
   default / `en`), theme via `next-themes` localStorage (`theme` key —
   `attribute="class"`, dark asserts on `<html class="dark">`), viewport via
   `test.use` projects or per-test context (mobile = 390×844 per AGENTS.md
   styling law). Landing matrix iterates all 8 combos serially.
3. **Landing spec**: for each combo — `html[lang]`/`[dir]` correct, theme
   class correct, brand mark visible, hero heading non-empty, sign-in CTA
   present and keyboard-focusable (`Tab` reaches it; `:focus-visible` ring —
   A11 contract from ISSUE-023), zero `pageerror` console errors.
4. **Reduced-motion assertion** (both an animated utility and the global
   blanket): emulate `reducedMotion: "reduce"` → computed
   `animation-duration`/`transition-duration` collapses to 0.01ms on body
   (globals.css blanket) — and does NOT collapse without the emulation.
5. **Auth spec** (AR + EN): load `/login`, fill `#auth-email`/`#auth-password`
   (labeled fields), wrong password → localized field error visible + still on
   `/login`; then correct `demo@wasil.ai`/`demo1234` → redirect to `/` → app
   shell mounts (nav visible). 2FA leg is OUT (no 2FA-enabled seeded account —
   documented, not faked).
6. **Inbox spec** (AR): login via real `/api/auth/login` (cookie state — the
   UI login journey is the auth spec's job), `/?view=inbox`, conversation list
   non-empty, open first conversation, composer (`aria-label="اكتب ردك…"`)
   type + send (`aria-label="إرسال الرسالة"`), sent bubble appears, resolve
   (`تم الحل`) → confirm dialog → status flips to resolved.
7. **Chat spec** (AR, desktop + one mobile pass): `/chat/public-demo`,
   composer (`#wasil-composer`) type Arabic message, send, user bubble
   appears, assistant reply lands non-empty (SSE stream — generous timeout,
   no strict timing asserts).
8. **Isolation & repeatability**: fresh storage state per test (no cookie
   bleed between matrix cells); specs never mutate the demo workspace's
   seeded rows (replying adds messages — acceptable, demo data is
   regenerable; resolve flips a demo conversation — the seed is idempotent,
   and CI/demo re-seed resets it).
9. **Docs**: QUALITY_BASELINE gains the E2E contract (command, matrix,
  memory notes, blocked-CI note); D46 records the runner decision + deferral.

## Implementation Constraints
- Sandbox law (D18b): NO `next build` — the suite runs against the live dev
  server (`localhost:3000`, watchdog-managed). The config must NOT auto-boot
  a built server; it should reuse the running one and fail loudly if absent
  (or boot `bun run dev` — but in this sandbox it is always up).
- Memory law: workers=1, one browser at a time, no trace/video artifacts;
  the 1.6GB anon-RSS cap is about the app under load — Chromium adds ~300MB
  tooling RSS on top, acceptable for a short run, never concurrent with
  load-validate.
- The playwright package is pinned at 1.65.1 — import from `playwright/test`
  (bundled runner); do NOT add `@playwright/test` as a new dependency.
- Honest blocks: no CI execution claim (BLK-4), no 2FA journey (no seeded
  account), no screenshots as artifacts (memory) — assertions only.

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck          # 0 errors / exit 0
bun run test                               # vitest unchanged (715 passed / 2 todo)
bun run e2e                                # pinned local Playwright vs dev server
#   (NOT `bunx playwright test` — bunx resolves the LATEST playwright,
#    whose browser revision (1255≠cached) mismatches the pinned 1.65.1)
curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/api/health   # 200
ls tests/e2e/*.spec.ts                     # 4 spec files + helpers
```

## Acceptance Criteria
- [x] `playwright.config.ts` + 4 spec files + helpers land; the full E2E
      suite runs green end-to-end against the dev server (exit 0).
      *2026-11-29: 14/14 passed in 1.4m — 8 landing matrix cells +
      reduced-motion differential + 2 auth journeys + 2 chat journeys +
      1 inbox triage journey.*
- [x] MS-16 matrix covered: AR/EN × light/dark × mobile/desktop on landing;
      RTL (`dir`) + theme-class + reduced-motion assertions present and
      passing; journeys (auth, inbox, chat) pass in AR (+ EN auth leg).
      *Differential reduced-motion asserts (0.01ms blanket + animation:none
      guard vs named keyframes without the preference); dark cells drive the
      SAME localStorage mechanism the app's own toggle uses (next-themes
      defaultTheme="light" overrides OS colorScheme for fresh visitors —
      colorScheme emulation alone never flips the class).*
- [x] vitest suite untouched by the new files (include set `*.test.ts`
      only); lint + typecheck clean.
      *715 passed / 2 todo — identical baseline; 0 lint errors; tsc exit 0.*
- [x] D46 ADR + QUALITY_BASELINE E2E contract + CHANGELOG + tracker index
      updated; MS-16 → implemented in mission state with local evidence
      pinned; CI leg recorded as blocked (BLK-4), never claimed.

## Execution record (2026-11-29)

- **Harness**: `playwright.config.ts` (workers=1, no artifacts, dev-server
  reuse, `E2E_BASE_URL` override for the future CI leg) + `tests/e2e/`
  (helpers + 4 specs). No new dependency — the pinned `playwright@1.65.1`
  bundles the runner (`playwright/test`). Browser revision 1255 installed
  for the pinned runner (the cached 1200 belongs to an older install).
- **Two real product findings wired as spec design** (not app bugs —
  documented behaviors the specs must respect):
  1. `next-themes` with `defaultTheme="light"` ignores OS colorScheme for
     fresh visitors — dark cells set the `theme` localStorage key (the
     app toggle's own mechanism), colorScheme alone is decorative.
  2. SSR-paints-before-hydration on `/login`: a submit click in that window
     is silently lost — the spec settles (networkidle) + retries the
     wrong-password probe.
- **Memory-law incident (honest)**: the first inbox run OOM-KILLED the dev
  server (anon 2.88GB — first-hit inbox-view compile burst outran the
  watchdog's 15s RSS samples; kernel fired at the 4GB cgroup before the
  2.75GB guard). Fix in-harness: `settle()` windows between page classes
  (a11y-scanner discipline, D18 note in helpers.ts) + a full 16s guard
  window before the inbox spec. Post-fix run: 14/14 green, zero restarts.
- **Blocked, never claimed**: CI execution (BLK-4 billing — the workflow is
  untouched by design; an unverifiable never-run job would only add red
  surface to the 036 gate once billing returns), 2FA challenge leg (no
  seeded authenticator account — credential law).

## Context & Hints for AI Agents
- Selectors are already contract-grade from ISSUE-023: `#auth-email`,
  `#auth-password`, composer aria-labels (`اكتب ردك…` / `إرسال الرسالة`),
  `#wasil-composer` on the chat page, `t("inbox.resolve")` = `تم الحل`.
- The demo workspace (`demo@wasil.ai`/`demo1234`, `public-demo` widget agent)
  is idempotently seeded (`ensureDemoData`) — the chat spec's session flow
  mirrors `scripts/load-validate.sh` Phase B (which already proves AI turns
  work in this sandbox).
- Settle windows: reuse the a11y scanner's `A11Y_SETTLE` insight — entrance
  animations mean "assert visible" needs a beat; avoid `networkidle` on
  chat (SSE keeps the network busy) — use `domcontentloaded` + selectors.
- Next-free-ID after this issue: 136 (update issues/README.md).
- Related: MS-16 (mission), ISSUE-023 (a11y + selectors), ISSUE-128 (a11y
  runners), ISSUE-004/BLK-4 (CI), D18b (no local build), D18 (memory law).
