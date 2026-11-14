---
name: "Inbox three-pane overflow — header painted under details pane (1280) + 94px chat collapse (lg band)"
id: "ISSUE-095"
labels: ["epic:ux-polish", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-092", "ISSUE-094"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-095 — Inbox three-pane overflow: header under details pane + lg-band chat collapse

## Overview

Found during the ISSUE-094 session's live audit of the production artifact
(:3000, the same bytes the platform deploys). Two related layout defects in
the flagship inbox, both measured — not eyeballed — with element rects:

1. **1280px (xl, the audit-standard desktop width): the chat header
   overflowed its pane and painted BENEATH the details pane.** Measured
   header min-content 376–404 px vs 350 px available (sw > cw): the
   header-level status pill (113 px) + inline Resume AI (114) + Resolve (94)
   + avatar + paddings exceeded the pane; `Resolve`'s right 26–54 px were
   covered by the details panel (`Details` heading starts x=935, button
   right edge x=989), and the contact title block collapsed to **0 px
   width** (name invisible in both AR and EN).
2. **1024–1279 px (lg band): the forced third column collapsed the chat
   pane to 94 px at 1024** — thread text and composer wrapped per-character,
   the takeover chip stacked vertically; the view is unusable on
   tablet-landscape and small laptops. `docOverflow` stayed false because
   ancestors clip — only rect measurement exposed it.

Root cause (both): pane visibility and header content were keyed to VIEWPORT
breakpoints (lg/xl) while the actual constraint is the CARD's available
width (sidebar 240 + list 320 + details 320 + paddings). lg+ always showed
three panes; the header's shrink-0 children summed past the flex-1 chat
pane's real width.

## Fix (2 files, committed with the evidence above)

`inbox-details-pane.tsx`
- Persistent third column now needs **xl** (`hidden xl:flex`, `xl:w-80
  xl:flex-none`); below xl the existing md sub-view pattern still reaches it
  via the ⋯ menu → Details (that menu is now available at every width — see
  chat-pane change). Back button inside the pane: `xl:hidden`.

`inbox-chat-pane.tsx`
- **Status badge rides the title meta line** (`ms-auto shrink-0` after the
  channel icon / agent chip — both truncate via `min-w-0`) instead of a
  header-level pill.
- **Resume AI + Resolve collapsed into the overflow menu at ALL widths**
  (the <lg menu lost its `lg:hidden`). Same two-click contract as before —
  both actions open confirm dialogs anyway. Take over remains the ONE
  primary inline CTA: it appears exactly when AI is handling, so the header
  itself keeps its status cue.
- Result: header worst-case min-content ≈ 226 px (takeover visible) vs
  432 px available at 1024; at 1280 the contact title keeps ≥131 px.

## Verification

- **Measured simulation on the live production DOM** (EN, 1280): header
  scrollWidth 376 → 350 (fits), contact title 0 → 172 px; screenshot
  reviewed (AR RTL): title + agent chip + badge + ⋯ all visible, no paint
  under the details pane.
- **1024 measured pre-fix**: chat pane 94 px, header sw 376 vs cw 94 —
  quantified the band the fix removes (post-fix chat pane = 432 px there).
- **Gates**: `tsc` 0 · `eslint` 0 errors (11 pre-existing warnings) ·
  `vitest` 300 passed (34 files) · commit 936e92c.
- **Honest limitation**: the rebuilt artifact (and therefore the on-screen
  pixel check of the FINAL code) ships with the next platform publish — the
  sandbox cannot run builds (AGENTS.md / D18b; a manual `build.sh` run was
  killed by the platform supervisor, a dev sidecar was OOM-killed beside the
  browser). DOM-level measurement + static gates stand in until then; this
  limitation is shared with ISSUE-094's publish retry.

## Files

- `src/components/app/inbox/inbox-chat-pane.tsx`
- `src/components/app/inbox/inbox-details-pane.tsx`
