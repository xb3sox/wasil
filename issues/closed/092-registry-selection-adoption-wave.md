---
name: "Registry review & selection wave — adopt the best shadcn blocks/components (sidebar kit, button-group, breadcrumb, context-menu, hover-card, resizable)"
id: "ISSUE-092"
labels: ["epic:design-system", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-091"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-092 — Registry review & selection wave (blocks + components)

## Overview

User directive: "Review and select the best blocks and components from the
shadcn/ui UI libraries/registries for the app … reuse and enhance pre-built,
polished components from the libraries to save time and ensure consistency."
Method: real CLI registry search (`bunx --bun shadcn@latest search/view` — npm
runner fails on the repo's `overrides` EOVERRIDE, bunx is the project runner),
inspect before installing, adopt what fits the product, document every skip.

## Registry review evidence (2026-11-14, CLI-verified)

- `@shadcn` (official, configured): 17 sidebar blocks, dashboard-01, 5 login
  blocks, 78 chart items, button-group (ui), field/empty/item/kbd/input-group
  already installed & (mostly) adopted in prior waves.
- `@tailark`: 59 hero + 13 stats marketing blocks — EN-only hardcoded demo
  copy, own design language.
- `@originui`: not a resolvable registry namespace in this environment
  (CLI error: unknown registry, needs manual URL config) — kit
  Popover+Command combobox pattern covers the need.
- Trace chat primitive: **not present** in the published new-york-v4 style
  (`view @shadcn/trace` → 404). Existing message/bubble/marker/message-scroller
  kit covers the chat surface.

## Selection matrix (verdicts)

| Candidate | Source | Verdict | Reason |
|---|---|---|---|
| **Sidebar kit migration** (`collapsible="icon"` rail) | `ui/sidebar.tsx` (installed, 0 uses) | **ADOPT — W1** | Last big hand-rolled → kit migration (ISSUE-059 B5): collapsible icon rail, built-in mobile Sheet, ⌘B toggle, kit tooltips; replaces the fixed `w-60` aside. |
| **Sidebar-07 pattern** | @shadcn block | ADOPT (pattern only) | Reference for collapsible icon behavior; no install needed (kit present). |
| **ButtonGroup** | @shadcn/ui (not installed) | **ADOPT — W4** | Connected controls: DataTable pagination cluster; kit-consistent segmented actions. |
| **Breadcrumb** | `ui/breadcrumb.tsx` (installed, 0 uses) | **ADOPT — W2** | agent-detail "Agents / {name}" (ISSUE-059 B4 leftover). |
| **ContextMenu** | `ui/context-menu.tsx` (installed, 0 uses) | **ADOPT — W3** | Inbox conversation rows: right-click parity with row actions. |
| **HoverCard** | `ui/hover-card.tsx` (installed, 0 uses) | **ADOPT — W2** | Knowledge chunk previews (agents domain), replacing title-attr chips where present. |
| **Resizable** | `ui/resizable.tsx` (installed, 0 uses; dep present) | **ADOPT — W2** | Playground chat ↔ config split (ISSUE-059 B6 leftover). |
| dashboard-01 | @shadcn block | REJECT | Ships @dnd-kit/@tabler deps + EN demo data; would duplicate the existing overview. SidebarInset pattern adopted via W1 instead. |
| login-01/02/03/04/05 | @shadcn blocks | REJECT | Auth pages already rebuilt (bilingual, RTL, brand card); blocks are EN-only demos. |
| tailark hero/stats | @tailark blocks | REJECT | Landing is custom-built to brand/RTL/honesty constraints (same verdict as aceternity in ISSUE-078). |
| chart-* blocks | @shadcn | REJECT | ChartContainer composition already covers area/donut/radial/bar; no new endpoints/data (honesty rule). |
| Drawer | installed, 0 uses | SKIP | All mobile flows already native-feeling Sheets (ISSUE-059 B6 marked optional); forced adoption = churn. |
| Toggle / NavigationMenu / Menubar / AspectRatio / InputOTP-extra | installed/unused | SKIP | No product fit (documented in ISSUE-059 exclusions; B1 audit found no manual active-state rows). |
| Trace | @shadcn | UNAVAILABLE | 404 in new-york-v4 style; existing chat kit covers. |
| @originui | community | SKIP | Registry not resolvable in this environment; kit patterns cover. |

## Plan (team of experts, disjoint file ownership)

- **W1 (Task 5-a) — Sidebar kit migration.** Owns: `ui/sidebar.tsx` (RTL
  logical-utility audit), `app/app-shell.tsx`, `app/shell/sidebar-nav.tsx`,
  `app/shell/usage-card.tsx` (only if needed), `dicts/shellfix.ts`.
  Preserve: nav-config single source, role gating, unread escalation badge,
  OrgSwitcher header, legal links foot, mobile Sheet parity, trial banner.
- **W2 (Task 5-b) — Agents power-UX.** Owns: `agents/playground.tsx`
  (Resizable split), `agents/agent-detail.tsx` (Breadcrumb), `agents/source-preview-sheet.tsx`
  (HoverCard chunk preview), `dicts/agents.ts`.
- **W3 (Task 5-c) — Inbox ContextMenu.** Owns: `inbox/inbox-list-pane.tsx`,
  `dicts/inboxfix.ts`.
- **W4 (Task 5-d) — ButtonGroup + DataTable pagination.** Owns:
  `ui/button-group.tsx` (new install), `shared/data-table.tsx`, `dicts/core.ts`.
- Orchestrator: verification matrix + bookkeeping + dead-code sweep
  (animated-grid-pattern 0-importer check against registry build source).

## Constraints

- Preserve all behavior, contracts, i18n parity (AR = EN keys, enforced by
  tests). RTL: every touched kit audited for physical l/r utilities → logical
  equivalents, verified in browser both directions.
- Agents run targeted `tsc`/`eslint` only; orchestrator runs the full gate
  matrix (tsc, eslint, vitest, i18n-check, rg residue, browser AR×EN×dark×390px).

## Acceptance criteria

1. Desktop sidebar collapses to an icon rail and back (⌘B + trigger), with kit
   tooltips; mobile keeps drawer parity; AR-RTL mirrors correctly.
2. agent-detail shows a kit Breadcrumb; inbox rows have a ContextMenu with
   parity to visible actions; playground splits via Resizable (session-safe).
3. DataTable pagination uses the kit ButtonGroup.
4. No new fabricated data/copy; i18n parity green; all prior tests green.

## Execution record — 2026-11-14 (all waves, orchestrator-verified)

**W1 (Task 5-a) — Sidebar kit migration: SHIPPED.**
`ui/sidebar.tsx` extended backward-compatibly (controlled `openMobile`/
`onOpenChangeMobile` pair so navigate() can close the drawer; `mobileTitle`/
`mobileDescription` for a localized sr-only Sheet dialog; `SidebarInset
asChild`; `hsl(var(--sidebar-*))`→`var(--sidebar-*)` token fix in the outline
variant; trigger icon `rtl:-scale-x-100`). `sidebar-nav.tsx` rewritten on
`SidebarGroup/GroupLabel/GroupContent/Menu/MenuItem/MenuButton` with
`isActive`, localized mirrored tooltips (tooltip-object API), unread badge as
`SidebarMenuBadge` + collapsed-only pip; decision: accent bar dropped in favor
of the kit isActive treatment. `usage-card.tsx` hidden in icon rail via
`group-data-[collapsible=icon]:hidden`. `app-shell.tsx` on
`SidebarProvider/Sidebar(side per lang, collapsible="icon")/SidebarInset` with
Header (brand+OrgSwitcher / rail-only compact brand), Footer (usage + legal
links); skip link, `#main-scroll`, mobile page title, banner, palette, all
queries byte-identical. **Orchestrator store fix (post-wave):** the one-flag
semantics collapsed the expanded rail on every navigation and booted the rail
collapsed — `store.ts` split into `sidebarOpen` (desktop, boots expanded) +
`sidebarMobileOpen` (drawer, boots closed); `navigate()/applyNavigation()` now
reset only the drawer flag; `app-shell.tsx` wires both controlled pairs.
Browser-verified: boot 240px → trigger/⌘B → 48px rail (`data-collapsible=icon`)
→ back; expansion persists across navigations; AR right-dock (right edge = vw,
48px rail left=1392@1440) with mirrored trigger icon + tooltips; usage card
hidden in rail; mobile 390px drawer 288px opens per-dir (AR right/EN left) and
closes on navigate; dark mode clean; zero horizontal overflow.

**W2 (Task 5-b) — Breadcrumb SHIPPED; Resizable + HoverCard: evidence-based SKIPS.**
`agent-detail.tsx` header opens with the kit breadcrumb
`nav.agents / {agent.name}` — parent is a real `BreadcrumbLink asChild` button
sharing the exact store `navigate("agents")` call (dirty-guard + URL sync
behave identically); page item `dir="auto"` + truncation; mobile 44px target;
`agents.breadcrumbLabel` (AR "مسار التنقل" / EN "Breadcrumb") overrides the
kit's hardcoded English aria-label; separator mirroring inherited from the kit
(`rtl:-scale-x-100` — computed `scale: -1 1` verified in the AR browser).
Skips: playground is a single chat column (no config rail to split —
`ResizablePanelGroup` would fight the tabs dirty-guard for zero gain);
source-preview-sheet renders chunk text fully (no truncated/title-attr chips
for HoverCard to enrich). Both remain installed for future natural homes.

**W3 (Task 5-c) — ContextMenu SHIPPED (parity rule held).**
Row actions verified live in `inbox-view.tsx`: takeover/resumeAi/resolve/assign
live only in the chat-pane header + `<lg` dropdown behind role gates — the row
exposes exactly one action (open). `inbox-list-pane.tsx` wraps each row in
`ContextMenu/ContextMenuTrigger asChild` + single-item content reusing the
existing `biz.leads.openConversation` key (no new keys; no invented actions);
kit file audited — already logical-utility clean. Right-click verified EN +
AR (menu "فتح المحادثة" at cursor, portal-rendered outside the ScrollArea);
keyboard Menu-key/Shift+F10 path documented; touch long-press additive.

**W4 (Task 5-d) — ButtonGroup SHIPPED + DataTable pagination rewired.**
`bunx --bun shadcn@latest add button-group -y` (npm runner EOVERRIDES on this
repo's overrides field — bunx is the project runner; CLI prompts for existing
files needed stdin `yes n` to preserve the customized button/separator).
Fixed the known CLI bare-`from "cn"` import + mirrored 4 physical utilities to
logical s/e (`rounded-s-none`, `border-s-0`, `rounded-e-none`, `rounded-e-md`);
upstream deltas documented in a source header. `data-table.tsx` pagination
footer: `ButtonGroup` = `ButtonGroupText` page indicator (tabular-nums) +
`ButtonGroupSeparator` + prev/next icon Buttons (`size-11 sm:size-8` touch
targets, chevrons keep the kit `rtl:-scale-x-100`), zero prop changes for
consumers. **Real copy bug fixed:** all 8 `dt.*` keys were missing from every
dict (raw keys like `dt.rowsPerPage` leaked into rendered tables) — added
AR+EN: pagination/columns/rowsPerPage/total/pageOf/prev/next/noResults.

**Registry hygiene (orchestrator):** dead `animated-grid-pattern.tsx` (0
importers since ISSUE-089's hero motion-law removal) + stale
`registry/dist/wasil-animated-grid-pattern.json` deleted; spurious `cn@0.5.2`
dep (CLI side-effect of the bare-import bug) removed from package.json.

## Verification matrix (all executed 2026-11-14)

- `bunx tsc --noEmit` → 0. `bun run lint` → 0 errors (11 pre-existing tooling
  warnings). `bun run test` → 34 files / **300 passed** (2 todo, 1 skipped
  knowledge-upload env-gated). `i18n-check` → **1373 AR = 1373 EN**.
- Residue: 0 BorderBeam refs, 0 bare `from "cn"`, 0 physical l/r utilities in
  `button-group.tsx`, 0 `space-y/x` in touched files.
- Browser (agent-browser, real flows): EN-LTR desktop 1440 — sidebar 240→48→240
  via trigger + ⌘B, rail `data-collapsible=icon`, expansion persists across
  navigation; agent-detail breadcrumb renders + navigates back; inbox
  right-click → "Open conversation" → chat opens; platform/tenants + billing
  ledger render. AR-RTL — sidebar right-docked (expanded + 48px rail + mobile
  288px drawer), trigger icon mirrored, breadcrumb text/aria Arabic with
  mirrored chevron, context menu "فتح المحادثة" at cursor, dark mode clean.
  Mobile 390px — drawer opens per direction, closes on navigate, zero
  horizontal overflow everywhere. Landing + /login smoke: authenticated
  redirects correct, 0 page errors.
- Honest limitations: ButtonGroup prev/next cluster is code-verified but not
  click-exercised — no seeded surface currently exceeds one page (billing
  ledger `pageSize=0` by design; platform tenants 6 rows; PAGE_SIZES floor is
  10), so the footer never renders in the current seed. Resizable/HoverCard/
  Drawer/Toggle/NavigationMenu/Menubar/AspectRatio = documented skips (matrix
  above). Trace primitive 404s in the published new-york-v4 style.
