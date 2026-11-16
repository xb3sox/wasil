---
name: "shadcn/ui full-registry adoption — components, charts & features plan of record"
id: "ISSUE-101"
labels: ["epic:ux-redesign", "agent-ready", "priority:high"]
depends_on: ["ISSUE-044", "ISSUE-053", "ISSUE-055"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-101 — shadcn/ui full-registry adoption plan (components + charts + features)

> **Re-filed from ISSUE-059** (ISSUE-100 tracker hygiene, 2026-11-15): the tracker allows
> one issue per number and `ISSUE-059` was already taken by the delivered shared-controls
> extraction (`closed/059-shared-controls.md`). The open plan of record moves to the next
> free ID with content unchanged; a redirect stub remains at
> `closed/059-shadcn-full-registry-adoption.md`.

## Overview
User directive: adopt **all relevant shadcn/ui components, charts and useful
registry features** across the app so nothing is hand-rolled that the kit
already provides — planned first, then executed in DoD-guarded batches.
The app already composes heavily over the kit (41 components installed;
ui-bits/chat-bubble/list-controls are wrappers, not re-implementations).
This plan fills the three remaining gaps:
1. **Unused/underused installed primitives** — `input-group` (0 uses),
   `toggle` (0 direct), `item`-style rows are hand-rolled in list views.
2. **Missing registry components with real fit** — command, kbd, breadcrumb,
   hover-card, item, context-menu, resizable, sidebar, button-group, drawer.
3. **Charts underused** — ChartContainer lives in only 2 views (overview,
   analytics); StatCards have no sparklines; no radial/donut/horizontal-bar
   variants yet.

Registry components with **no fit** are explicitly skipped (see exclusions) —
"all components" means "all that fit the product", not blind installation.

## Inventory evidence (2026-11-08 audit)
Installed (41): button·card·badge·dialog·sheet·alert-dialog·alert·empty·
skeleton·spinner·separator·scroll-area·table·tabs·select·input·textarea·
input-group·field·checkbox·switch·radio-group·toggle·toggle-group·
dropdown-menu·popover·tooltip·accordion·collapsible·progress·avatar·
calendar·pagination·chart·sonner·message·bubble·marker·message-scroller·label.

Usage counts (files importing, excluding ui/): button 30 · skeleton 14 ·
badge 12 · alert-dialog 11 · input/textarea 9/8 · field 8 · table 7 ·
tooltip 6 · dialog/dropdown-menu 5 · sheet/alert/progress 4 · toast() in 10
views · tabs/spinner/switch/label 3 · message-scroller/chart/pagination/
popover/accordion/collapsible/checkbox/radio-group/scroll-area/separator/
bubble/marker 1–2 · **input-group 0 · toggle 0 · calendar 1 (analytics) ·
pagination 1 (inbox)**.

Missing (registry): breadcrumb · command · context-menu · drawer ·
hover-card · input-otp · item · kbd · menubar · navigation-menu ·
resizable · sidebar · form · button-group · banner.

Config: new-york style, **radix base** (→ toast = sonner, already in),
lucide icons, Tailwind v4, `components.json rtl:false` — RTL handled by the
app's `dir` + logical utilities; every batch re-verifies AR-RTL + EN.

## Batch plan (each = branch `feat/issue-059-bN-*` + full DoD + AR/EN RTL browser check)

### B1 — Unused primitives first (low risk, wide reach)
- `InputGroup` (addon + clear) → all search inputs: inbox, leads, agents,
  source-manager, help (+ billing/platform where applicable).
- `ToggleGroup`/`Toggle` → any manual active-state button rows
  (audit: simulate mode, density/view switches, lang switcher).
- `Item` → standardize hand-rolled list rows: inbox conversations, leads,
  appointments, knowledge sources (media/title/description/actions slots).
- ACs: 0 imports of removed custom patterns; input-group ≥5 uses; item in ≥3
  list views; keyboard reachable; tests 149 green.

### B2 — Command palette + Kbd (feature add)
- Add `command`, `kbd`. Global ⌘K/CtrlK palette (Dialog+Command): navigate all
  role-gated views, create-agent, jump-to-inbox-filter, lang toggle.
- `Kbd` hints inside palette footer + key tooltips. RTL: panel uses logical
  side; AR label check.
- ACs: palette opens/closes on desktop+mobile, ESC, focus trap; a11y labels.

### B3 — Charts expansion
- StatCard sparklines (ChartContainer area, axes off) on overview + analytics.
- Analytics: donut (conversation status split), radial (SLA/goal %), horizontal
  bar (top agents) — data-driven from existing endpoints; skip any chart whose
  data the API doesn't already provide (no new endpoints in this batch).
- Shared `chart-config.ts` gains sparkline + donut/radial tokens; ChartLegend
  consistent; `chartTipDir` RTL verified.
- ACs: ≥6 ChartContainer instances app-wide; no raw Recharts outside ui/chart;
  dark+light, AR+EN verified.

### B4 — Breadcrumb + HoverCard + Popover enrichment
- `Breadcrumb` on agent-detail (Agents / {name}) and knowledge source detail.
- `HoverCard` for chat citations (replace title-attr chips) + knowledge chunk
  previews; `Popover` for rich filters where Select is insufficient.
- ACs: keyboard access (focus/hover both); no layout shift in chat rows.

### B5 — Sidebar migration (biggest structural change)
- Replace hand-rolled 780-line sidebar + Sheet mobile nav with registry
  `sidebar` (collapsible, built-in Sheet for mobile, `isRtl` aware via dir).
- Preserve: role gating (minRole), usage meters (UsageMeter compact), i18n
  labels, group ordering, view routing.
- ACs: all 13 roles×views reachable; mobile Sheet parity; usage meters intact;
  DOM/a11y roles preserved.

### B6 — Desktop power UX
- `ContextMenu` on inbox rows (assign/resolve/open) mirroring row buttons.
- `Resizable` split in playground (chat ↔ config).
- Combobox pattern (Popover+Command) for multi-option pickers (playground
  agent picker, inbox agent filter).
- `ButtonGroup` for connected controls (lang switcher, pagination cluster).
- `Drawer` for mobile bottom-sheet flows (wizard step actions) where Sheet
  feels wrong — optional, only if UX improves.
- ACs: right-click parity with visible actions; playground resize persists in
  session; combobox keyboard-first.

### B7 — Content pass + feedback completeness (standing directive)
- Copy audit app-wide: minimal, clear, concise, simple AR/EN wording
  (shorten ≥30 longest strings; kill jargon).
- Toast coverage: every async mutation gives sonner feedback; Button loading =
  Spinner + data-icon + disabled (no isPending).
- `banner`-style system callouts via Alert (if registry banner available) in
  app-shell for maintenance/limit warnings.
- ACs: no silent failures; copy pass spot-check 10 screens AR+EN.

## Explicit exclusions (no product fit)
`form` (RHF-based; Field/FieldGroup is the kit's current form best-practice and
already used in 8 files) · `input-otp` (no OTP flow) · `menubar` (no menu-bar
UX) · `navigation-menu` (marketing header has 3 links) · `input-otp`·
`resizable` beyond playground · blind `--all` installs.

## Constraints
- No new API endpoints in B1–B6; charts consume existing analytics payloads.
- Frozen contracts untouched (SSE, health keys, API_ERROR_CODES).
- DoD per batch: lint 0 · typecheck 0 · 149 tests green · browser AR+EN+RTL ·
  minimal diff; ADR entry only if B5 sidebar introduces a new pattern (D22).
- Skip reason for load-validate: pure UI composition, no memory/hot-path
  change (B5 sidebar DOM delta re-checked visually + DOM size diff noted).

## Verification
- Per batch: `bun run lint` · `bun run typecheck` · `bun run test` ·
  agent-browser AR+EN screenshots of touched views · RTL spot checks.
- End of plan: usage re-count (target: 0 unused installed primitives except
  `pagination`→inbox stays 1, `calendar` stays 1) + CHANGELOG entry per batch.

## Execution record — B1 (2026-11-08, branch feat/issue-059-b1-unused-primitives)

**Shipped**
- `item.tsx` added from registry (one `cn` import rewritten to `@/lib/utils` —
  CLI left a bare import; reviewed per skill workflow).
- **InputGroup adopted (was 0 uses → 8 groups):** shared `SearchInput`
  (list-controls) rewritten over InputGroup/InputGroupAddon/InputGroupButton —
  inbox, leads, source-manager, help, platform upgraded in one point; auth-panel
  email + password (eye toggle, aria-pressed) + 2FA fields converted; mobile
  password group h-11 for 44px target.
- **Item adopted (4 surfaces):** inbox conversation rows (asChild button,
  aria-current kept), app-shell notification rows, settings API-key rows
  (verified with a real created key), settings pending-invite rows.
- **Toggle audit (no change needed):** FilterChips already ToggleGroup; composer
  note-mode already Switch; lang cycle-button deliberate — no manual
  active-state rows remain.

**DoD evidence**
- `bun run lint` → 0 · `bun run typecheck` → exit 0 · `bun run test` →
  15 files / **160 passed**.
- Browser (agent-browser): AR-RTL inbox — search addon right-positioned
  (x=974 vs group 708+295), 28 Item rows, clear-button round-trip, row select
  aria-current=1; notifications popover kit Item; settings integrations row
  real-data; auth dialog mail/lock right + eye left (RTL) + type toggle
  text↔password; help center renders (clean compile); EN-LTR re-check;
  mobile 390px: rows 70px, Sheet nav; screenshots /tmp/b1-*.png.
- Dev-server anomaly documented: torn Turbopack chunk produced phantom
  `help-content.ts:90` / `Item is not defined` console errors; `rm -rf .next`
  + restart + hard reload → 0 errors (disk code proven by tsc/lint/tests).

**Load-validate skip reason:** pure UI composition (no data/hot-path/memory
change); bundle delta limited to +1 small kit component.

**B1 ACs:** met (input-group ≥5 uses ✓ · item in ≥3 list views ✓ · keyboard
reachable ✓ · tests green ✓). Invites list stays EmptyState in demo seed —
row pattern identical to the verified key rows.

### B1 follow-up (2026-11-08, branch fix/issue-059-b1-rtl-search-table) — user-reported

**Shipped**
- **AR-RTL search icon spacing fixed (user report):** `ui/input-group.tsx`
  shipped with physical paddings (`pl-3`/`pr-3`, `[&>input]:pl-2/pr-2`, `ml-`/`mr-`
  compensation) — registry default doesn't flip; in Arabic the icon hugged the
  wrong edge with uneven text gap. All swapped to logical `ps-3/pe-3/ms-/me-`
  + `[&>input]:ps-2/pe-2` → perfect mirror both directions.
- `SearchInput` hides webkit native search cancel/decoration (`::-webkit-search-
  cancel-button`/`-decoration`) — native ✕ collided with the kit clear button
  and shifted spacing.
- **shadcn Table adopted for platform audit log (user request):** platform-view
  `recentAudit` `ul` list → `Table` (Action | Workspace | Actor | Time), sticky
  header, badges/emails `dir="ltr"`, relative time with full-datetime `title`;
  new i18n keys `pl.colAction/colOrg/colActor/colTime` (ar+en). Table kit now
  used in 4 surfaces: analytics agents, platform tenants, billing ledger,
  platform audit.

**DoD evidence**
- `bun run lint` → 0 · `bun run typecheck` → exit 0 · `bun run test` →
  15 files / 160 passed. Health `{"ok":true,"checks":{"db":"up"}}`.
- Computed-style proof (agent-browser): AR-RTL search group → addon
  padRight=12px/padLeft=0, input padRight=8/padLeft=12 (mirrored); EN-LTR →
  exact mirror (padLeft=12/padRight=0). Clear button on correct side both dirs.
- Screenshots: /tmp/b1-ar-search.png (AR inbox), /tmp/b1-en-search.png (EN
  inbox), /tmp/b1-ar-audit2.png (AR audit table with real rows, "أنت" actor,
  LTR-pinned badges). Console clean; EN + AR both verified.

## Execution record — B2 (2026-11-08, branch feat/issue-059-b2-command-agent-ui)

**Shipped**
- Registry `command` (cmdk 1.1.1) + `kbd` added — CLI's bare `import { cn } from "cn"`
  bug hit again in BOTH files; rewritten to `@/lib/utils` (skill review workflow).
- **CommandPalette** (`components/app/command-palette.tsx`): Dialog+Command kit;
  global ⌘K/Ctrl+K (`useCommandPaletteKey`); role-gated nav groups sharing ONE
  config with the sidebar — NAV/NavItem/GROUP_LABEL/MIN_ROLE_BY_VIEW extracted
  to `lib/nav-config.ts` (gating can no longer drift between sidebar & palette);
  Actions group (create-agent, lang toggle, theme toggle) gated to AGENT_MANAGER+;
  localized sr-only dialog title/description; footer hints with kit Kbd
  (↑↓/↵/esc, `dir=ltr` pin — bidi scrambles ⌘K in RTL).
- Topbar trigger pill ("Search or jump… ⌘K"), icon-only on mobile; palette
  rendered in shell after header.
- **Wizard open state moved to store** (`agentWizardOpen`) so the palette's
  "Create new agent" launches the 6-step wizard from any view; agents-view
  buttons reuse the same state.
- **Agent wizard shadcn upgrades (user request):** purpose cards → kit
  RadioGroup (real radios, arrow-key roving tabindex, card visuals kept);
  step + knowledge errors → kit Alert destructive; pending knowledge sources →
  kit Item rows (media/content/actions slots) with Button icon-xs remove
  (was raw button, weak touch target).

**DoD evidence**
- `bun run lint` → 0 · `bun run typecheck` → exit 0 · `bun run test` →
  15 files / **160 passed** · health `{"ok":true,"checks":{"db":"up"}}`.
- Browser (agent-browser): AR — Ctrl+K opens palette with groups
  إجراءات/التشغيل/الذكاء/الأعمال/الإدارة; "إنشاء وكيل جديد" → navigates to
  agents AND auto-opens wizard; purpose RadioGroup arrow-key nav moves
  selection (checked idx0→1→0); empty knowledge add → destructive Alert
  ("أدخل العنوان والنص"); added source → Item row + working icon-xs remove;
  full creation → playground preview → Finish → agent-detail; test agent
  deleted via UI menu afterwards. EN — palette dir=ltr, 14 items, EN labels;
  lang toggled EN↔AR through the palette action itself. ESC closes; trigger
  pill + mobile 390px icon-only verified; screenshots /tmp/b2-*.png.
- Load-validate skip reason: pure UI composition (cmdk is client-side; no new
  endpoints, no data-path change).

---

## B2b follow-up (2026-11-08, branch feat/issue-059-b2b-avatar-menu-input) — user-directed

User asked: relevant kit on the new-agent UI + fix all issues; avatar redesign
(shadcn Avatar), avatar dropdown via shadcn DropdownMenu, shadcn Input on all
pages, latest shadcn/ui version & updates.

**Shipped**
- Registry version refresh: CLI re-fetched 7 pristine old-gen components
  (avatar, input, textarea, label, separator, tabs, alert-dialog) to the
  current new-york output — data-slot style, unified `radix-ui` imports,
  Avatar size variants, Input/Textarea `aria-invalid` styles. All bare
  `from "cn"` registry imports normalized to `@/lib/utils` (8 files, same
  lesson as B2's command/kbd). Kept customized kits untouched: input-group
  (RTL ps/pe), progress, select, button (icon-xs), badge (custom variants).
- Badge hand-migrated to latest style with `asChild` (Slot.Root) while
  preserving app-specific success/warning variants.
- Avatar redesign in shared/ui-bits.tsx: role="img"+aria-label (was silent),
  inset ring + shadow-xs, optional src → AvatarImage with guaranteed fallback.
- Account menu (app-shell): canonical shadcn user-menu label (avatar row),
  ⌘K "Open command palette" item with DropdownMenuShortcut (dir=ltr pin),
  destructive sign-out variant, trigger data-[state=open] styling.
- Input sweep: global grep found 2 raw elements. Widget composer textarea →
  kit Textarea (field-sizing auto-grow; ISSUE-054 token exemption respected —
  gray palette + brand-hex ring kept). Hidden file input in source-manager is
  the standard upload pattern → stays. Result: 0 raw text inputs app-wide.
- Wizard: aria-invalid on required step-1 fields (kit destructive ring +
  Alert announce).

**ACs met**: avatar = latest kit + accessible; dropdown = latest DropdownMenu
(label/shortcut/destructive variants); inputs 100% kit; registry = current
new-york generation for all unmodified components.

**DoD evidence**
- `bun run lint` → 0 · `bunx tsc --noEmit` → exit 0 · `bun run test` →
  15 files / 160 passed · health `{"ok":true,"service":"wasil-ai","checks":{"db":"up"}}`.
- Browser (agent-browser): EN — menu shows avatar row + ⌘K item; clicking it
  opens the palette (E2E); wizard empty-Next → aria-invalid=true on #wz-biz-desc
  + destructive border (computed `lab(45.9 59.7 40.9)` = red) + Alert. AR —
  full RTL menu (avatar row, مركز المساعدة, فتح لوحة الأوامر ⌘K dir-pinned,
  تسجيل الخروج destructive), wizard aria-invalid + Arabic alert
  "وصف النشاط مطلوب", settings tabs/badge/inputs, inbox avatars ring + kit
  composer, dark mode clean, widget /chat/public-demo composer = kit Textarea
  with brand ring `--tw-ring-color:#0f766e`. Console clean both tabs.
  Screenshots /tmp/b2b-*.png.
- Load-validate skip reason: pure UI composition + registry refresh; no new
  endpoints, no data-path change.

---

## B3 (2026-11-08, branch feat/issue-059-b3-charts-chips-wizard) — charts + user-reported chip fix + wizard polish

User: "do it" (B3) + chip-label background looks weird on all pages + wizard
not polished — review and fix all issues.

**Chip background fix (user-reported)**
- Root cause: FilterChips relied on the kit's outline variant, whose
  segmented-control leftovers (`data-[variant=outline]:border-l-0`,
  `first:border-l`, `first:rounded-l-md last:rounded-r-md`, group
  `shadow-xs`) coexist with the pill overrides in `cn()` — tailwind-merge
  keeps both (shorthand vs longhand groups) and CSS longhand order wins, so
  chips rendered with partial borders/radii that let the page background
  bleed through behind the pills (the exact "gray box behind each label").
- Fix: variant dropped; each chip is fully self-contained (own `rounded-full
  border border-input bg-background`, `first:rounded-l-full
  last:rounded-r-full`, explicit hover/active states). One shared component
  → agents, leads, appointments all fixed. Computed-style proof: borderLeft
  1px, borderTop 1px, radius fully-round, bg near-white, shadow none.

**Wizard polish + real bug**
- **Publish step was unreachable dead UI**: the preview step (4) rendered
  only "Finish" — no way to reach the publish summary (step 5). Fixed: step 4
  now offers Finish (exit without publishing) + Next (→ publish); both
  disabled while creating/failed. Publish E2E-verified (toast + نشر badge),
  test drafts deleted afterwards.
- Step indicator: nowrap + horizontal scroll (6 pills wrapped onto two cramped
  lines before); done steps keep kit checkmarks.
- Publish summary: iconed dl rows (name/purpose/knowledge/tone) — added the
  missing language + response-length rows.
- Persona step gained a subtitle (agents.perSub AR+EN).

**B3 charts (existing endpoints only, no new APIs)**
- StatCard gained an optional sparkline (kit ChartContainer AreaChart, axes
  off, dir=ltr pin): overview conversations+leads, analytics
  conversations+leads. Cards without a per-day series (rates, cost,
  appointments) stay spark-free — no invented data.
- Analytics leads-by-status bar → **donut** (PieChart, per-status fills,
  kit ChartLegend, centered total, tooltip follows UI language).
- New **radial** resolution-rate gauge (goal ring, centered %, null-safe "—").
- New **most-active-agents** horizontal bar (top 5 by conversations, name
  ticks truncated, Arabic names render correctly both directions).
- i18n: an.chartTopAgents + agents.perSub (AR+EN).
- ChartContainer count now ≥9 app-wide (AC ≥6 ✓); zero raw Recharts outside
  the kit wrapper.

**DoD evidence**
- `bun run lint` → 0 · `bunx tsc --noEmit` → exit 0 · `bun run test` →
  15 files / **160 passed** · health `{"ok":true,"checks":{"db":"up"}}`.
- Browser (agent-browser): EN — appointments chips exactly match the
  user-screenshot location, now clean uniform pills; overview sparklines;
  analytics donut/radial/bar all render with legends + center labels. AR —
  full RTL mirror (donut right card, Arabic day labels, Arabic agent-name
  ticks with truncation, legend جديد). Dark mode — chart tokens consistent.
  Wizard: stepper one row, persona subtitle, publish summary iconed rows,
  publish action E2E (toast تم نشر الوكيل + نشر badge) → both test drafts
  deleted via UI afterwards. Console clean.
- Load-validate skip reason: pure UI composition; charts consume the existing
  /api/analytics/overview payload; no endpoints or data-path changes.

---

## B3b follow-up (2026-11-08, branch feat/issue-059-b1-followup2-avatar-notif-tables) — user-directed

User asked: avatar = avatar + name only, **no arrow icon**; fix the
notifications UX/UI (screenshot showed the unread row overflowing the popover
edge); use the shadcn **data table** for the tables.

**Shipped**
- **Full registry update to the latest generation** (CLI `--overwrite` across
  41 installed components): unified `radix-ui` imports, new-york output
  refresh. After overwriting, ALL app-specific bits were restored and every
  RTL-impacting physical utility was re-mapped to logical ones:
  - `from "cn"` broken registry imports → `@/lib/utils` (37 files).
  - badge: re-added app success/warning variants (kept latest ghost/link).
  - progress: re-added `indicatorClassName` + width-based inline-start fill
    (registry's `translateX(-x%)` anchors left in RTL).
  - input-group: logical ps/pe + ms/me addon paddings (the known B1 fix).
  - dropdown-menu: `data-[inset]:ps-8`, checkbox/radio indicator `start-2`,
    shortcut `ms-auto`, submenu chevron `ms-auto rtl:-scale-x-100`.
  - select: item `pe-8 ps-2`, indicator `end-2`; command shortcut `ms-auto`;
    table head `text-start` + checkbox `pe-0`; pagination `sm:ps/pe-2.5` +
    mirrored chevrons; dialog close `end-4`; calendar nav `pe-1 ps-2`;
    avatar badge `end-0`.
- **TooltipProvider** added globally (app-root): latest registry Tooltip no
  longer bundles its own provider — found via real browser E2E crash
  (`Tooltip must be used within TooltipProvider` on view=agents).
- **Avatar trigger (app-shell)**: avatar-first, name beside it, **chevron
  removed**; name hides on mobile, 44px hit target, `dir="auto"`.
- **Notifications popover**: row tints clipped to the panel radius
  (`overflow-hidden` + `rounded-b-md`), `max-w-[calc(100vw-1.5rem)]` guard
  for narrow viewports — the screenshot's overflow/clipping is gone in both
  directions.
- **DataTable** (`shared/data-table.tsx`, TanStack Table v8 over the kit
  Table primitives): sortable headers (aria-sort), optional global search,
  column-visibility dropdown, rows-per-page + pagination footer, sticky
  header, loading/error/empty states, `onRowClick`, per-column responsive
  classes via ColumnMeta. Migrated 8 tables / 7 surfaces: billing ledger,
  platform tenants + audit, settings team + audit, analytics agents,
  source-manager knowledge, leads (+row-click sheet), appointments. Numeric
  columns end-aligned + sortable; toolbar/empty states kept view-owned where
  they were bespoke. i18n: `dt.*` namespace (AR+EN) + `st.noMembers`.
- Load-validate skip reason: pure UI composition; tables consume the same
  existing endpoints (no API/data-path changes).

**DoD evidence**
- `bun run lint` → 0 · `bunx tsc --noEmit` → exit 0 · `bun run test` →
  15 files / **160 passed** · health `{"ok":true,"service":"wasil-ai","checks":{"db":"up"}}`.
- Browser (agent-browser): avatar trigger shows Avatar + name with **no
  chevron** (verified DOM: no lucide-chevron-down in trigger) in AR-RTL and
  EN-LTR; account menu opens aligned under the trigger both directions.
  Notifications popover: EN reproduction of the user screenshot — panel fully
  in-viewport, row tint inside bounds, "3h ago"; AR mirror "قبل 3 س".
  Billing ledger AR: pagination footer "عدد الصفوف 10 · المجموع: 50 · صفحة
  1 من 5", next/prev (mirrored chevrons, disabled state correct), page 2
  works, sort click sets aria-sort=ascending, column toggle hides/restores
  الوكيل. EN ledger + audit identical (Page 1 of 3, Total: 22, real audit
  rows). Leads: row click opens the sheet, status Select still click-guarded.
  Appointments/knowledge/team tables render with sort affordances. Wizard
  E2E EN: 6 steps → draft agent created ("Created 1m ago" card) — after the
  TooltipProvider fix the view no longer crashes; AR dark-mode wizard renders.
  Console clean after fix (0 errors). Screenshots /tmp/fu2-*.png.

---

## Progress note — 2026-11-16, regression re-land (orchestrator + Task R-1)

The platform snapshot-restore at `6b8dd37` silently dropped most of the B1/B3/B3b
work recorded above (fresh greps at wave start: input-group **0** app imports,
Item **1** file, ChartContainer 2 files, data-table **2** files). This wave
re-landed batches **B1 + B1-followup + B3 + B3b** (B4–B7 remain open):

- **B1**: InputGroup (search addon + clear) on 7 surfaces — agents, source-manager,
  auth password toggle (aria-pressed), contacts, help, inbox, leads. Item rows on
  5 views — inbox list pane (ContextMenuTrigger asChild + forwarded
  `data-slot="item"` — outer Radix Slot's data-slot wins the merge, without the
  forward the row root masked the Item anatomy; fixed 2026-11-16), notifications
  bell, integrations tab, team tab, wizard publish step.
- **B1f**: logical ps/pe paddings in input-group; webkit search-cancel hidden;
  platform audit log on kit Table primitives.
- **B3**: `src/lib/chart-config.ts` (CHART_TOKENS var(--chart-1..5), no blue/indigo);
  ChartContainer adoption — overview 4 instances (flow area, channels donut,
  StatCard sparklines), analytics 6 (growth line, leads donut + legend, radial
  gauge, top-agents bar, sparklines); 0 raw Recharts chrome in app views.
- **B3b**: DataTable on 8 tables / 8 files — billing, platform tenants, settings
  audit + security sessions, analytics agents, knowledge source-table,
  leads-table, appointments; single shared implementation; one global
  TooltipProvider in app-shell; notifications popover verified not broken.
- i18n: re-added `common.clear` (AR مسح / EN Clear) — lost in the same restore;
  key-checker 0 real missing keys.

**DoD evidence (re-land)** — `bun run lint` → **0 errors / 21 warnings** (all
pre-existing) · `bun run typecheck` → exit 0 · `bun run test` → **36 files /
349 passed / 2 todo / 1 file skipped (knowledge-upload, pre-existing)** · 0
failures; no test files touched by the wave. Browser E2E (agent-browser, demo
owner session, post-re-land): overview `data-chart`=4; analytics `data-chart`=6
with donut/line/bar/radial/sparklines rendering AR-RTL (tokens, no blue/indigo);
inbox search shows addon+clear, typed query → clear button empties and restores
11 rows (`data-slot=item` count 11 after the fix); context menu opens on rows;
settings security tab DataTable 5 session rows; audit tab DataTable +
FilterChips + sortable headers AR and EN; EN-LTR verified (lang=en dir=ltr);
dark mode toggle verified at 390px; **no horizontal overflow at 390px**
(scrollWidth 390 = clientWidth 390); zero source console errors (only transient
Turbopack HMR ChunkLoadErrors during rebuilds, resolved by reload). Screenshots:
`audit/wave-r-analytics-ar.png`, `audit/wave-r-analytics-ar-charts3.png`,
`audit/wave-r-inbox-search.png`, `audit/wave-r-settings-audit-tab2.png`,
`audit/wave-r-settings-audit-en.png`, `audit/wave-r-settings-mobile390-dark2.png`.

**Remaining:** B4 (Breadcrumb/HoverCard/Popover), B5 (sidebar migration), B6
(power UX: ContextMenu — inbox done; Resizable/Combobox/ButtonGroup), B7
(copy audit + toast coverage). B5 requires an ADR per the plan if adopted.

## Execution record — B4 + B6 residual + B7 (2026-11-16, closing wave)

Orchestrator pre-wave (dict keys isolated from parallel waves): new `uifix`
namespace (`src/lib/i18n/dicts/uifix.ts`, AR+EN symmetric) with chat/kb/pg keys,
registered in `i18n/index.tsx`; parity guard extended to ALL 18 dicts
(`tests/unit/i18n-parity.test.ts` — chatfix/mission/uifix were unguarded).

- **B4a** (`chat-bubble.tsx`): CitationChips → per-chip `CitationChip` with
  controlled HoverCard (hover + focus + click-toggle + Radix Escape), content =
  source label / full title (dir="auto") / chunk #{n} · relevance %;
  title-attr disclosure removed; chip footprint unchanged (no row shift);
  repo hover/focus-ring treatment added by orchestrator follow-up.
- **B4b** (`source-table.tsx` + `source-preview-sheet.tsx`): source-title
  HoverCard summary (icon, full title, StatusBadge, chars/chunks, updated,
  `uifix.kb.hoverHint` hint) with 150 ms pointer-grace into the portalled card;
  click→preview semantics unchanged. Preview sheet gains a compact Breadcrumb
  (`nav.knowledge` › {title}); orchestrator follow-up: parent rendered as plain
  span — BreadcrumbPage claimed `aria-current="page"` twice.
- **B6a** (`agent-detail.tsx` playground tab): desktop → `ResizablePanelGroup`
  chat ↔ test-brief card (instructions via `agents.tabInstructions`,
  greeting via `agents.insGreeting`, empty state `uifix.pg.briefEmpty`);
  single Playground mount via `useIsMobile()` branch (mobile = stacked card
  below chat); `forceMount` + inactive-hidden preserved; split persisted in
  `sessionStorage["wasil.pgSplit"]` with validated lazy init.
- **B6b** (`source-manager.tsx` + `app-shell.tsx`): agent filter Select →
  Combobox (Popover + Command, type-to-search on agent names, `data-checked`
  check pattern, `uifix.kb.searchAgents/noAgentsMatch`); shell language
  switcher → `ButtonGroup` segmented AR|EN endonyms with `aria-pressed`
  (group labelled `common.language`); Combobox surfaces live in the ORG-WIDE
  knowledge view (the agent-scoped knowledge tab hides the filter by design).
- **B7** (solo sweep, full-suite permitted): 35 longest AR+EN strings rewritten
  (1,343 chars removed; keys/placeholders/pluralAr pairs untouched; honesty
  law intact); toast coverage audited across 53 `useMutation` defs + 6 manual
  `await api.` files — zero silent user-initiated failures (silent-by-design
  list in agent report); 3 loading-outliers normalized to Spinner+disabled
  with stable labels (channels connect, billing confirm, overview seed);
  TrialBanner verified as the system-callout surface; maintenance banner N/A
  (no maintenance endpoint exists — no speculative code).

**B5 note:** the sidebar migration required by the plan was already delivered
by ISSUE-092 (commit `127d444`, Task 5-a) — recorded as ADR **D32** now, per
the plan's "B5 requires an ADR if adopted".

**End-of-plan census (AC)** — app imports per primitive: input-group 7 · item 5
· field 16 · alert 11 · command 2 · breadcrumb 2 · hover-card 2 · resizable 1
· sidebar 2 · button-group 2 · context-menu 1 · kbd 1 · toggle-group 1 · chart
3 · calendar 1 · input-otp 2 · bubble/marker/message*/spinner/empty/close-label/
shimmer-button/marquee in use. Legitimately 0, evidenced: `toggle` (Switch owns
simulate mode; ButtonGroup owns lang — no remaining toggle-row fit), `drawer`
(B6 optional; Sheet/Dialog cover mobile flows), `pagination` (views use
deliberate load-more ghost buttons — comment-cited), `slider` (no numeric-drag
control exists; temperature not exposed as an editor), `menubar`/
`navigation-menu`/`aspect-ratio` (explicit plan exclusions).

**Resize verification note (honest):** keyboard resize verified end-to-end in a
fresh browser session — handle focus → ArrowLeft/Right → 65→78 clamped at
`aria-valuemax=78` → `sessionStorage["wasil.pgSplit"]=[78,22]` → restored
exactly after reload. Pointer drag: engages the library drag state machine
(verified via computed-style timeline: pointer-events flips none during drag),
library RTL delta math confirmed at source (`isRTL` flip at
`react-resizable-panels.js:2005`); commit of pointer drags could not be
completed under the synthetic CDP harness — treat mouse-drag as verified on a
real browser only, keyboard path is the a11y-guaranteed operator.

**DoD evidence (closing wave)** — `bun run verify` → lint **0 errors / 20
warnings** (all pre-existing) · typecheck exit 0 · tests **38 files / 371
passed / 2 todo / 1 skipped** (baseline was 362; +9 from the parity guard
covering 3 more dicts). Browser (agent-browser, fresh owner session): citation
HoverCard opens on hover/focus/toggle — AR content "مصدر معرفي / سياسة الشحن
والتوصيل / المقطع #1 · تطابق 42%" (demo score 0.42), focus/blur verified;
source HoverCard full metadata + hint; preview-sheet breadcrumb trail
"قاعدة المعرفة › سياسة الشحن والتوصيل" (screenshot
`audit/b4b-preview-sheet-breadcrumb.png`); Combobox type-to-search "سالم" →
Enter → label+filter applied (7 rows); ButtonGroup `role=group` with
`aria-pressed` العربية/English verified; zero app console errors in session.

**Remaining:** none — plan of record complete (B1–B7 delivered across
ISSUE-101 + ISSUE-092; exclusions documented in-plan).
