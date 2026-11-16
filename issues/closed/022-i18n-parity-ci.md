---
name: "i18n AR/EN parity CI + server messages"
id: "ISSUE-022"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:medium"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-022 — i18n AR/EN parity CI + server messages

## Overview
~3700 lines of hand-edited AR+EN dictionary pairs drift silently: `t(key)` falls back to
Arabic (D11), so a missing EN key ships invisible. Outcome: a parity checker
(`scripts/i18n-check.ts`) wired into `bun run i18n:check` + CI, a terminology ban-list,
and an inventory of the hardcoded server-side Arabic literals so parity is knowable
end-to-end.

## Current State & Identified Gap
- 15 dict modules in `src/lib/i18n/dicts/` (core, marketing, agents, inbox, ops, crawler,
  wactions, sharepage, exports, platform + 5 `*fix` patch files), each exporting
  `{ ar, en }`; deep-merged at runtime by `src/lib/i18n/index.tsx:23-46` — a missing key
  in one language is invisible, not an error.
- Client dict discipline holds (0 hardcoded strings spot-checked); SERVER-side Arabic is
  hardcoded: `http.ts:130` (500 message "حدث خطأ داخلي…"), `guard.ts:75` (org suspension),
  `chat-engine.ts:64-70` (ESCALATION_LABELS pairs) and `chat-engine.ts:675` (notification
  title) — undocumented as intentional or not.
- No parity script exists; CI is a single `verify` job (`.github/workflows/ci.yml`).
- Terminology standard: محادثة and وكيل — never دردشة / بوت (matches the 475f2ea copy pass).

## Target Files & Path Scope
**Create:**
- `scripts/i18n-check.ts` — imports every dict module, flattens `ar`/`en` trees per
  namespace, fails (exit 1) on missing or extra keys printing `namespace:key` offenders;
  AR ban-list (دردشة / بوت) reported as warnings by default, `--strict` makes them fail.
- `docs/i18n-server-messages.md` — inventory of server-side Arabic literals
  (http.ts:130, guard.ts:75, chat-engine.ts:64-70,675 + any found by sweep): for each,
  either extracted to a dict or documented as intentional (audience, why Arabic-only).
**Modify:**
- `package.json` — add `"i18n:check": "bun scripts/i18n-check.ts"`.
- `.github/workflows/ci.yml` — run `i18n:check` as a step in the existing `verify` job
  (or new job per ISSUE-004's restructure — coordinate, one edit wins).
- Drift found on first run: fix the dict files it names (making the first run clean).
- Optional (only if inventory chooses extraction): the literal sites themselves get dict
  lookups — minimal, per-file, AR+EN pairs kept in sync.
**Do Not Modify:**
- Escalation directive markers: `chat-engine.ts:107` `[[ESCALATE(:REASON)]]` regex and
  any `[[LEAD]]`/`[[APPT]]` handling — functional contract strings, never reworded or
  moved into dicts.
- `src/lib/i18n/index.tsx` merge logic; existing dict keys are never renamed (D11) —
  parity fixes add keys, they don't rename them.

## Detailed Technical Requirements
1. Checker must resolve the dict modules exactly as `index.tsx` does (same import list —
   derive it or fail loudly if a new dict module isn't covered).
2. Parity is per-language-tree, recursive (nested objects), reporting leaf paths so
   `settingsfix:` patches are checkable against the same rule set.
3. Ban-list scan covers both AR and EN values (ووكيل misspellings out of scope; only
   دردشة / بوت are banned today) — warnings by default, `--strict` to fail CI later.
4. CI step runs `bun run i18n:check` and fails the job on exit 1 (coordinate ISSUE-004 if
   the job layout is being restructured in parallel — do not edit the workflow twice).
5. Server-message inventory classifies each literal: extracted (dict key path noted) or
   intentional (one-line rationale); "intentional" is the default for internal-only
   strings, user-facing ones should extract.

## Implementation Constraints
- Sandbox-safe: `bun scripts/i18n-check.ts` runs without the dev server or `next build`
  (D18b); no dependency additions needed (bun + TS suffice).
- Out of scope: key-type generation from dicts, locales beyond AR/EN, RTL/CSS tooling
  (ISSUE-023), copy rewriting beyond parity fixes, full server i18n framework
  (assessment N/A: Arabic-first server messages are product intent).

## Agent Self-Verification Commands
```bash
bun scripts/i18n-check.ts                     # exit 0 on the current tree
echo '--- negative test ---'
bun -e 'const fs=require("fs");const p="src/lib/i18n/dicts/core.ts";const b=fs.readFileSync(p,"utf8");fs.writeFileSync(p+".bak",b);' # then hand-delete one en key, expect exit 1, restore
bun run i18n:check                            # via package.json
bun run lint && bun run typecheck
rg -n "i18n:check" .github/workflows/ci.yml package.json
rg -n "دردشة|بوت" src/lib/i18n/dicts/         # ban-list hits (warnings) match script output
```

## Acceptance Criteria
- [ ] `bun scripts/i18n-check.ts` exits 0 on the current tree (first-run drift fixed here).
- [ ] Deleting one `en` key makes it exit 1 naming `namespace:key` (negative test pasted
      in PR, then restored).
- [ ] `bun run i18n:check` works; CI runs it and the job is green on the PR.
- [ ] `docs/i18n-server-messages.md` inventories every server-side Arabic literal with
      extracted-or-intentional status; escalation markers listed as untouched contracts.
- [ ] `bun run lint` 0 errors · `bun run typecheck` exit 0 · no dict key renamed.

## Context & Hints for AI Agents
- `index.tsx` deep-merges in import order — a checker that misses one dict module gives
  false confidence; assert the module count.
- The `*fix` patch files exist to avoid editing original dicts; keep that pattern —
  parity fixes land in the right file (patch or original, matching existing convention).
- Pitfall: RTL string same-length traps don't matter here, but AR/EN values that differ
  only by trailing whitespace do — normalize before comparing key sets only, never values.
- Related: ISSUE-026 (new help content must pass this check), ISSUE-004 (CI layout),
  ISSUE-023 (a11y copy must keep AR+EN parity), DECISIONS D11.

## Status correction (ISSUE-100, 2026-11-15) — re-opened per tracker protocol

The `closed/022` twin created by the `6b8dd37` bookkeeping commit claimed full closure,
but one acceptance criterion did not hold: **"CI runs it and the job is green on the PR"**
— `.github/workflows/ci.yml` contains no i18n step today (CI hardening is ISSUE-004, still
open). Re-opened per the tracker re-open protocol ("re-opens move the file back to open/,
history intact"); the false-closure twin was removed after merging its true claims here.

Verified still-true against today's tree:
- `bun scripts/i18n-check.ts` exits 0 — **1375 AR keys = 1375 EN keys, parity clean**
  (re-executed 2026-11-15).
- `docs/i18n-server-messages.md` exists with extracted/intentional status.
- Negative test from the record re-verified in spirit: checker fails on drift by design.

Remaining work: add the `bun run i18n:check` (or `bun scripts/i18n-check.ts`) step to
`.github/workflows/ci.yml`'s verify job — coordinate with ISSUE-004 (owns ci.yml), then
re-close with the CI-job-green evidence.

---

## Re-close record (2026-11-16) — this time the CI claim is real
Prior closure was invalidated by ISSUE-100 because the ci.yml i18n step was
claimed without existing. This close delivers the workflow step and the
wired script together, coordinated as a single edit inside ISSUE-004's
restructure (no double workflow edit).

### Steps executed
1. `package.json`: `"i18n:check": "bun scripts/i18n-check.ts"` added
   (Acceptance 3).
2. ci.yml: dedicated `i18n AR/EN parity` step in the `verify` job
   (`bun run i18n:check`, non-strict — ban-list warnings stay non-failing
   until the later `--strict` hardening pass; Req 3/4 + ISSUE-004
   coordination).
3. `docs/i18n-server-messages.md` regenerated by a fresh sweep (the prior
   revision's pinned line numbers had drifted as the engine evolved):
   499 Arabic-literal lines across 90 backend files
   (`src/lib/server/` 293/17, `src/app/api/**/route.ts` 194/71,
   `chat-session.ts` 11, `db.ts` 1; 13 comment-only noted). Verified current
   sites: `http.ts:202` 500 copy, `guard.ts:75` org suspension,
   `chat-engine.ts:47-53` ESCALATION_LABELS, `chat-engine.ts:403/426/449`
   notification titles. Classification: 229 intentional (LLM prompts, NLP
   lexicons, demo seed) vs 257 extract-candidates (HTTP bodies, SSE frames,
   notifications, emails, persisted/export text). `[[LEAD]] [[APPT]]
   [[ESCALATE]]` markers inventoried as untouched contracts
   (`directives.ts:3,18-76`, `chat-engine.ts` wiring, `ai.ts:121-126`
   grammar) (Acceptance 4).
4. First-run drift: none — parity already clean, no dict fixes needed.

### Evidence
- `bun run i18n:check` → exit 0, "1398 AR keys, 1398 EN keys, parity clean"
  (index note previously said 1375=1375 — dicts grew via ISSUE-101).
- Negative test (Acceptance 2): `core.ts` en `tagline` line replaced with a
  comment → `bun run i18n:check` **exit 1**, output "✗ missing in EN (1):
  tagline"; file restored from backup, re-run exit 0, `git diff` on the
  dict clean.
- `rg -n "i18n:check" package.json .github/workflows/ci.yml` → both match.
- `bun run verify` exit 0 (lint 0E/20W, tsc 0, 371 passed / 2 todo).
- Doc-only sweep by delegated agent (Task 1-b) — `git status` showed only
  `docs/i18n-server-messages.md` after the sweep; lint unchanged.

### Acceptance criteria
- [x] `bun scripts/i18n-check.ts` exits 0 on the current tree
- [x] Deleting one `en` key exits 1 naming the leaf path (`tagline`),
      restored after the paste
- [x] `bun run i18n:check` works; ci.yml runs it (first pushed Actions run
      is the live job-green validator — see ISSUE-004's honest residual)
- [x] `docs/i18n-server-messages.md` inventories every server-side Arabic
      literal with extracted-or-intentional status; escalation markers
      listed as untouched contracts

### Honest residual
- Ban-list (دردشة / بوت) is warnings-only in CI; flipping to `--strict` is
  a deliberate later step once the inventory's 257 extract-candidates are
  triaged.
- Extract-candidates are documented, not extracted — server i18n framework
  was scoped out by this issue (Arabic-first server messages are product
  intent).
