# 023 — Accessibility audit (RTL, focus, contrast)

| | |
|---|---|
| **Epic** | EP6 — Product quality |
| **Labels** | `quality` |
| **Priority** | P1 |
| **Estimate** | L |
| **Depends on** | — |

## Problem
The Arabic-first RTL product has never had a systematic accessibility pass. Icon-only
buttons, focus states, contrast, and physical left/right CSS grew organically across the
marketing landing, the dashboard, and chat surfaces. Violations here lock out keyboard and
screen-reader users in the primary (RTL) experience.

## Context
- Surfaces: landing (`src/components/marketing/*`), dashboard (`src/components/app/app-shell.tsx`
  + views: inbox, agents, settings…), chat (`src/app/chat/[publicId]/chat-client.tsx`)
- Keyboard-heavy flows to walk: auth panel (`src/components/app/auth-panel.tsx`, incl. 2FA),
  inbox list → conversation → reply, chat send
- RTL comes from `dir` on `<html>` (D11); layouts claim logical CSS properties — audit, don't assume
- Fixes must keep AR+EN copy parity (issue 022) and the concise copy standard

## Acceptance criteria
- [ ] axe scans on landing, dashboard, and `/chat/[publicId]`: zero critical/serious violations, each fixed or waived with rationale in the PR
- [ ] Keyboard flows pass: auth sign-in/2FA, inbox triage, chat send — visible focus, logical tab order, no traps
- [ ] Consistent `:focus-visible` styles in `src/app/globals.css`; never suppressed on interactive elements
- [ ] Text contrast ≥ 4.5:1 in both themes and both languages; offenders fixed in `globals.css`/`tailwind.config.ts`
- [ ] RTL logical-props audit: physical `left/right/ml-/mr-/pl-/pr-` replaced with logical `ms-/me-/ps-/pe-/start/end` in audited surfaces
- [ ] Icon-only buttons carry `aria-label` (Arabic copy) — grep sweep + manual pass
- [ ] Re-scan clean, and issue 007's Definition of Done gains an a11y bullet (spot-check + axe on touched flows)

## Out of scope
- Formal WCAG certification, screen-reader scripting beyond smoke tests, third-party host pages embedding the widget (025)

## Verification
- `bun run lint && bun run typecheck`
- axe scan command per surface (documented in the PR, e.g. `bunx @axe-core/cli localhost:3000`) → 0 critical/serious
- Keyboard walkthrough of the three flows recorded in PR notes; `rg -n "aria-label" src/components/app | wc -l` covers icon buttons

## References
- Issues 007 (DoD bullet), 022 (copy parity), `src/app/globals.css`, `tailwind.config.ts`, DECISIONS D11
