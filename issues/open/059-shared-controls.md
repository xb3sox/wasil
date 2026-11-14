---
id: ISSUE-059
name: "Shared controls — FilterChips, IconChip, SearchField extracted to ui-bits"
labels: [design-system, refactor, epic-EP9]
depends_on: [ISSUE-056]
milestone: EP9
status: open
---

# ISSUE-059 — Extract the three diverged control families (audit DS-04, DS-07, DS-09)

## Scope
- **DS-04 (high)**: 4 filter grammars for the same control — hand-rolled chips (agents-view:108-121, leads:223-240), ToggleGroup rounded-full override (appointments:135-155), segmented Button group (analytics:142-193), Select dropdowns (inbox:421-445, compact variant — document, don't merge). Extract `FilterChips` (ToggleGroup-based) into ui-bits; adopt in agents/leads/appointments; promote analytics segmented control only if it joins the component.
- **DS-07 (med)**: 4 icon-chip scales (`size-8`/4 StatCard, `size-9`/4.5 help, `size-10`/5 agents+overview, `size-11`/5 detail+sections+login). Rule: sm=`size-8`, lg=`size-10` → `<IconChip size>` in ui-bits; migrate the sites.
- **DS-09 (med)**: 5 search geometries (source-manager, inbox, leads, help, platform) while kit `input-group.tsx` has 0 consumers. Extract `SearchField` in ui-bits (ps-9, icon start-2.5 size-4, clear size-6 rounded-full end-1.5); platform's bare variant either adopts or is documented as intentional.

## Acceptance
One component per family; `rg` shows the hand-rolled duplicates gone; visual parity AR+EN+dark. DoD battery green.
