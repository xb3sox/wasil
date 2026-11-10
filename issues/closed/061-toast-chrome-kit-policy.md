---
id: ISSUE-061
name: "Toast-tone policy, chat share-page chrome tokens, orphan-kit adopt-or-prune ADR, card a11y & touch targets"
labels: [design-system, policy, epic-EP9]
depends_on: [ISSUE-056]
milestone: EP9
status: closed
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

## Addendum (ISSUE-062 audit, 2026-11-10)

- Orphan-kit census (ARCH-09): exactly **17 files** with zero consumers — aspect-ratio,
  breadcrumb, command, context-menu, drawer, field, hover-card, input-group, input-otp,
  item, kbd, menubar, navigation-menu, resizable, sidebar, slider, toggle — plus
  `src/hooks/use-mobile.ts` (sidebar-only). Adopt-or-prune decision belongs to this
  issue's ADR. NOTE: sidebar/command/hover-card/breadcrumb/field are adoption targets
  of roadmap items B2 (⌘K), B4 (Breadcrumb/HoverCard), B5 (sidebar migration) — the
  ADR should weigh those before pruning.
- DS-04 resolved in 062: the last physical classes (`ml-auto` in menubar.tsx:238,
  context-menu.tsx:75) are now `ms-auto`.
- CSAT buttons confirmed `h-7 w-7` (~chat-client:677,691) for the touch-target sweep;
  agents-view role="button" card + nested DropdownMenuTrigger confirmed (:242-278).

## Resolution (closed)

### DS-12 — toast-tone policy enforced
- **46 outcome-positive plain `toast()` calls → `toast.success`** across agents-view, agent-detail (publish/pause/resume/archive/duplicate/delete/save/copy), agent-wizard (publish), source-manager (add/reprocess/delete), leads (status/delete/notes/create), inbox (send/note/summary/lead/status), knowledge (reindex), platform (plan set), settings (webhook test OK), appointments, app-shell (org switched), playground.
- **5 wrongly-plain error toasts in source-manager → `toast.error`** (+ wizard/playground error paths).
- Neutral info intentionally stays plain: the two `shellfix.noAccess` permission notices.
- Errors elsewhere already `toast.error` — verified by census.

### DS-13 — share-page chrome centralized
- `CHROME` constants object in `chat-client.tsx` (18 scattered gray/emerald/red/`#f6f7f8` literals → one documented fixed-light palette; merchant `config.color` stays inline per known decision). Includes variant-composed fragments (focusSurface/focusHeading/hover/hoverSecondary).

### DS-18 — skeleton tint decided: `bg-muted` (neutral)
- `ui/skeleton.tsx` `bg-primary/10 → bg-muted`; rationale in DECISIONS.md D21 (placeholders are neutral surfaces, not brand accents).

### DS-19 + QA-23 — ADR filed: DECISIONS.md **D21**
- Orphan kit (17 files + use-mobile) **RETAINED** with rationale (registry library, tree-shaken in prod, B2/B4/B5 adoption targets, field/input-group await form polish); re-census on every kit refresh.
- QA-23 sub-items verified clean: Button variants all consumed (default/destructive/outline/secondary/ghost/link/success/warning); `.text-balance` single definition.

### QA-10 + DS-15 — touch targets
- `size-11 sm:size-9` applied: agent-detail share/copy buttons (was size-7), wizard knowledge remove, inbox AI-summary refresh, marketing site-header theme toggle, agents-card actions trigger, leads delete, source-manager row actions, share-page CSAT thumbs (h-7 → h-11/sm:h-9), MessageScrollerButton jump controls ×3.
- app-shell:718 re-inspected: banner CTA is a text button (fine); size-7 notification chips are decorative aria-hidden spans, not targets — out of scope by definition.

### QA-22 — agents card a11y
- AgentCard: `role="button"` div → plain div (row click = pointer enhancement, BR-01 parity); real `<button>` inside the `<h3>` title (stopPropagation, aria-label, focus ring); dropdown trigger no longer nested in an interactive container.

### DoD evidence
- `bun run lint` → 0 errors / 5 pre-existing warnings · `bunx tsc --noEmit` → exit 0 · `bun run test` → 174 passed (18 files).
- Live browser (fresh session): share page /chat/public-demo renders CHROME palette (emerald online dot, 44px header/send buttons, CSAT h-11/sm:h-9), screenshot /tmp/061-share-page.png; agents card — title button navigates to agent-detail, actions dropdown opens natively with 5 items (Radix pointerdown — a bare `.click()` test artifact was ruled out), `cardRole=null`, `nestedInteractive=false` (screenshot /tmp/061-agents-card-ar.png); AR/RTL throughout.
