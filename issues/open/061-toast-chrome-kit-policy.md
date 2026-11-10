---
id: ISSUE-061
name: "Toast-tone policy, chat share-page chrome tokens, orphan-kit adopt-or-prune ADR, card a11y & touch targets"
labels: [design-system, policy, epic-EP9]
depends_on: [ISSUE-056]
milestone: EP9
status: open
---

# ISSUE-061 — Remaining medium/low findings bundled (audit DS-12/13/18/19/15, QA-10/22/23)

## Scope
- **DS-12 (med)**: toast-tone policy — outcome-positive → `toast.success` (sweep the 9 plain-toast files: agents 14, source-manager 13, leads 6, inbox 5, appointments, knowledge, platform, app-shell); neutral info stays plain.
- **DS-13 (med)**: chat share-page chrome hardcodes gray/emerald (`chat-client.tsx:569,573-599,626`) — centralize as documented constants or map to tokens; merchant `config.color` stays inline (known decision).
- **DS-18 (low)**: skeleton tint `bg-primary/10` vs neutral — decide and document.
- **DS-19 (low) + QA-23 (low)**: 17 orphaned kit files + unused Button variants + duplicate `.text-balance` (globals.css:200) — adopt-or-prune ADR (docs/decisions/), never silent.
- **QA-10 (med) + DS-15 (low)**: sub-44px icon targets on mobile (agent-detail:357,371, wizard:685, inbox:904, dense-table size-9s, site-header:102, app-shell:718, chat-client h-7 w-7) → apply the existing `size-11 sm:size-9` pattern; retire ad-hoc size-7/11 outside the scale.
- **QA-22 (low)**: agents-view:242-254 `role="button"` card contains a DropdownMenuTrigger (button-in-button) → card = plain div, activation on the title button.

## Acceptance
Toast tones consistent; share-page chrome centralized; ADR filed; touch-target pattern applied; no interactive-in-interactive. DoD battery green.
