---
name: "Accessibility audit + fixes"
id: "ISSUE-023"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-023 — Accessibility audit + fixes

## Overview
The Arabic-first RTL product has never had a systematic accessibility pass. Icon-only
buttons, focus states, contrast, and physical left/right CSS grew organically across the
landing, dashboard, and chat surfaces; violations lock out keyboard and screen-reader
users in the primary (RTL) experience. Outcome: axe-scan clean money surfaces, keyboard
flows that work, and global focus-visible styles.

## Current State & Identified Gap
- aria×440, role×55, sr-only×26 (occurrence counts) — present but unaudited; icon-only buttons have no coverage guarantee.
- 57 `:focus-visible` occurrences across components; `src/app/globals.css` has **no
  `:focus-visible` rule** (only a global `outline-ring/50` on `*` at `globals.css:144`) —
  focus visibility depends on per-component rules.
- RTL discipline is good but not complete: logical props (ps/pe/ms/me) are the norm;
  physical `pl-/pr-/ml-/mr-` survive in 3 shadcn files (menubar, context-menu, command).
- RTL comes from server-rendered `lang`/`dir` on `<html>` from the `wasil_lang` cookie
  (`src/app/layout.tsx:56-59`); D11 — audit, don't assume.
- Keyboard-heavy flows never walked end-to-end: auth panel on the homepage
  (`src/components/app/auth-panel.tsx`, incl. 2FA), inbox list → conversation → reply,
  chat send (`src/app/chat/[publicId]/chat-client.tsx`).

## Target Files & Path Scope
**Create:**
- `docs/a11y-audit.md` — per-surface axe results (before/after), waiver list with
  rationale, keyboard-walkthrough notes, the exact scan commands used.
- devDependency: `axe-core` (+ runner of choice, e.g. `@axe-core/cli` or
  `@axe-core/playwright` if already feasible) — runs are **local-only**; no CI browser
  job is required for this issue.
**Modify:**
- `src/app/globals.css` — global `:focus-visible` styles (token-based ring), never
  suppressed on interactive elements.
- `src/components/**` — fixes for flagged violations: contrast, aria-labels on icon-only
  buttons (Arabic copy), logical-prop replacements, tab-order/`aria-hidden` corrections.
  Scope: marketing (`sections.tsx`, `hero-chat.tsx`, `auth-panel.tsx` is app-side),
  dashboard views, chat surface.
- `src/components/ui/{menubar,context-menu,command}.tsx` — replace the 3 physical
  `pl-/pr-/ml-/mr-` utilities with logical equivalents.
- `.github/…` none — but ISSUE-007's Definition of Done gains one a11y bullet
  (coordinate that edit with 007's owner if it lands in parallel).
**Do Not Modify:**
- Copy meaning/terminology (AR+EN parity per ISSUE-022; concise copy standard 475f2ea),
  `layout.tsx` lang/dir mechanism, dict key names (D11), widget loader a11y on host
  pages (ISSUE-025's scope), tailwind.config.ts (inert under Tailwind v4 — ISSUE-035).

## Detailed Technical Requirements
1. axe scans on landing, dashboard (shell + inbox + agents + settings), and
   `/chat/[publicId]`: zero critical/serious violations after fixes; anything waived is
   listed in `docs/a11y-audit.md` with rationale.
2. Keyboard walkthroughs (recorded in the PR): auth sign-in/2FA, inbox triage
   (list → conversation → reply → resolve), chat send — visible focus, logical tab
   order, no traps.
3. Contrast ≥ 4.5:1 for text in both themes (next-themes dark mode) and both languages;
   offenders fixed in `globals.css` tokens or component classes — never by disabling
   the token system.
4. Icon-only buttons: grep sweep for `<Button size="icon"`/`size="sm" icon` + manual pass;
   every one carries `aria-label` with Arabic copy (EN via dict where the label is
   user-visible).
5. RTL: physical left/right utilities replaced with logical (`ms-/me-/ps-/pe-/start/end`)
   in all audited surfaces; the 3 shadcn stragglers fixed.
6. Fixes stay minimal per component — no refactors of working interactive logic.

## Implementation Constraints
- **Wave-conflict rule (README):** this issue touches many view files — run it solo or
  coordinate tightly; do not merge in parallel with other `src/components/**` work.
- Sandbox rules (D18b): no `next build`; verify against the running dev server at
  `localhost:3000`; axe runs local-only, no CI browser needed.
- Out of scope: formal WCAG certification, screen-reader scripting beyond smoke tests,
  third-party host pages embedding the widget (ISSUE-025), new lint rules (ISSUE-032).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
bunx @axe-core/cli http://localhost:3000 http://localhost:3000/help --exit   # 0 critical/serious
rg -n "focus-visible" src/app/globals.css                                    # global styles present
rg -n "\b[mp][lr]-" src/components src/app                                    # only justified hits remain
rg -c "aria-label" src/components/app src/components/marketing                # coverage non-zero per view
# keyboard walkthrough: documented in docs/a11y-audit.md + PR notes
```

## Acceptance Criteria
- [ ] axe: 0 critical/serious violations on landing, dashboard, `/chat/[publicId]`;
      waivers documented.
- [ ] Three keyboard flows pass; walkthrough notes in `docs/a11y-audit.md`.
- [ ] Global `:focus-visible` in `globals.css`; no suppression of focus on interactives.
- [ ] Contrast ≥4.5:1 both themes/languages; physical RTL utilities gone from audited
      surfaces (incl. the 3 shadcn files).
- [ ] Every icon-only button has an `aria-label`; ISSUE-007 DoD gains the a11y bullet.
- [ ] `bun run lint` 0 errors · `typecheck` exit 0 · AR+EN parity intact (ISSUE-022
      checker passes if present).

## Context & Hints for AI Agents
- Fix order that pays off: globals.css focus styles → contrast tokens → per-view axe
  violations → keyboard walkthrough → RTL stragglers; re-scan after each group.
- The widget iframe on `/chat/[publicId]` is cross-origin on customer sites — its
  internal a11y is in scope; the host page's is not.
- Pitfall: adding `aria-label` with hardcoded Arabic to a component rendered in both
  languages — use the dict when the label is visible to users, keep it static only for
  truly language-neutral cases (and note why).
- Related: ISSUE-007 (DoD), ISSUE-022 (copy parity), ISSUE-035 (owns tailwind.config),
  ISSUE-026 (empty-state copy), D11 (RTL/i18n law).
