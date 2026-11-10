---
id: ISSUE-059
name: "Shared controls — FilterChips, IconChip, SearchField extracted to ui-bits"
labels: [design-system, refactor, epic-EP9]
depends_on: [ISSUE-056]
milestone: EP9
status: closed
---

# ISSUE-059 — Extract the three diverged control families (audit DS-04, DS-07, DS-09)

## Scope
- **DS-04 (high)**: 4 filter grammars for the same control — hand-rolled chips (agents-view:108-121, leads:223-240), ToggleGroup rounded-full override (appointments:135-155), segmented Button group (analytics:142-193), Select dropdowns (inbox:421-445, compact variant — document, don't merge). Extract `FilterChips` (ToggleGroup-based) into ui-bits; adopt in agents/leads/appointments; promote analytics segmented control only if it joins the component.
- **DS-07 (med)**: 4 icon-chip scales (`size-8`/4 StatCard, `size-9`/4.5 help, `size-10`/5 agents+overview, `size-11`/5 detail+sections+login). Rule: sm=`size-8`, lg=`size-10` → `<IconChip size>` in ui-bits; migrate the sites.
- **DS-09 (med)**: 5 search geometries (source-manager, inbox, leads, help, platform) while kit `input-group.tsx` has 0 consumers. Extract `SearchField` in ui-bits (ps-9, icon start-2.5 size-4, clear size-6 rounded-full end-1.5); platform's bare variant either adopts or is documented as intentional.

## Acceptance
One component per family; `rg` shows the hand-rolled duplicates gone; visual parity AR+EN+dark. DoD battery green.

## Resolution (closed)

Three shared components landed in `ui-bits.tsx` (with the ISSUE-059 header documenting the families):

### FilterChips (DS-04) — ToggleGroup(single), rounded-full chip items, min-h-11/sm:min-h-9 (QA-10 touch targets), deselect-to-empty guard
- Adopted: agents-view (4 filters, was hand-rolled `aria-pressed` buttons), leads-view (ALL+5 statuses, was hand-rolled), appointments-view (ALL+5 statuses, was a ToggleGroup with per-site override classes — now delegates).
- Documented non-adoptions: analytics segmented range control (different control: 2-option segment, keeps its grammar), inbox Select dropdown filters (compact toolbar variant — per issue "document, don't merge").
- A11y upgrade: Radix roving-tabindex + `aria-label` group replaces hand-rolled `aria-pressed` arrays.

### IconChip (DS-07) — two scales: sm=size-8/size-4 icon, lg=size-10/size-5 icon; tones primary/muted/warning/success
- Adopted: StatCard (internal, tone-mapped), agents-view AgentCard, agent-detail header (11→10), source-manager rows (via new `sourceTypeIcon` component resolver), playground empty-state, help quick-cards (9→8) + escalation CTA, auth-panel demo-persona chips (conditional Spinner/icon passes as `icon`), marketing `IconTile` (now delegates; default 11→10).
- Intentional non-chips (not the tinted-chip family): agent-wizard step/purpose selected-state chips (selection semantics), chat-bubble avatars, app-shell notification chips (size-7 — 061 touch-target sweep owns).

### SearchField (DS-09) — one geometry: start icon + ps-9 + clear chip (size-6 rounded-full end-1.5, refocus on clear, optional clearLabel)
- Adopted: inbox list (was 20-line hand-rolled block + external searchRef — internalized), leads, source-manager (**ps-8 drift fixed → ps-9**), help (h-11/rounded-xl preserved via `inputClassName`; `clearLabel` prop keeps help dict keys alive), platform tenants (bare variant adopted — gains icon + clear).
- Acceptance greps: `rounded-full border px-3 py-1.5` → 0; search icon pattern → ui-bits only; `size-9/11 + bg-primary/10` → 0.

### DoD evidence
- `bun run lint` → 0 errors / 5 pre-existing warnings · `bunx tsc --noEmit` → exit 0 · `bun run test` → 174 passed (18 files).
- Live browser (AR/RTL): agents chips = 5 ToggleGroup items, active chip primary border + primary/10 bg, flexWrap=wrap; inbox SearchField ps-9 + clear chip `مسح البحث` 24px rounded-full after typing; leads = 6 chips + ps-9 search; help search keeps h-11/rounded-xl over ps-9; dark-mode chip/search render + EN switch verified; 0 page errors.
