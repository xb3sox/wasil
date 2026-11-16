# R-1 — full-stack developer — ISSUE-101 regressed batches re-land (B1 + B1-followup + B3 + B3b)

Date: 2026-11-16 · Scope: re-land only the batches lost to the platform snapshot-restore.
Batches B4/B5/B6/B7 explicitly out of scope; `tailwind.config.ts` untouched (other wave owns it).

## What I found (audit-first)

The assignment's "confirmed-current tree state" did not match the actual tree. A file-by-file
audit (grep + full reads of every surface listed in the batches) shows the B1/B1f/B3/B3b work
is **present and functioning** in the delivered snapshot — with **one genuinely regressed
artifact** (a dropped dict key) and zero half-migrated states. Evidence per batch below.

## Actual change made (1 file)

| File | Change |
|---|---|
| `src/lib/i18n/dicts/core.ts` | Re-added missing `common.clear` key (AR `مسح` / EN `Clear`), both `ar` + `en` `common` namespaces, placed after `remove`. This key is consumed by `shared/data-table.tsx:311` (DataTable no-matching-results Clear button). It was dropped by the restore while the `dt.*` namespace survived; in dev the runtime warned `[i18n] missing key "common.clear"` and rendered the raw key path as button text. Restores the verified B3b behavior. |

## Per-batch verification evidence (audit + DOM/browser)

### B1 — InputGroup + Item adoption
- InputGroup app usages (non-ui): **7 files** (≥5 AC) — `agents-view`, `source-manager`,
  `auth-fields` (email addon + password eye toggle with `aria-pressed`), `contacts-view`,
  `help-view`, `inbox-list-pane`, `leads-view`. Each search group has leading `Search` addon +
  trailing `InputGroupButton` clear (X) where a clear action makes sense; auth keeps the eye
  toggle instead (per B1 record). `rg -l "input-group" src/components/app --glob '!**/ui/**'` = 7.
- Item rows: **5 files** (≥3 views AC) — `inbox-list-pane` (conversation rows, asChild button,
  `aria-current` kept, ContextMenu preserved), `shell/notifications-bell`, `settings/integrations-tab`
  (API-key rows), `settings/team-tab` (pending invites), `agents/wizard-publish-step`.
  `rg -l "ui/item" src/components/app` = 5.
- Leads/appointments/knowledge are TanStack Tables (per instruction: not converted to Item —
  Item applies only where card/list rows exist).
- Sweep: 0 hand-placed Search-icon+Input combos, 0 raw `<table>` outside the kit, 0 `type="search"`.

### B1-followup
- (a) `ui/input-group.tsx` already uses logical paddings (`ps-3/pe-3`, `ms-/me-` addon
  compensation, `[&>input]:ps-2/pe-2`) — verified live: AR-RTL addon computed
  padding-inline-start = 12px / end = 0px (icon hugs the inline-start edge, mirrors in LTR).
- (b) `InputGroupInput` hides webkit search cancel/decoration.
- (c) `platform-view.tsx` audit feed renders via kit `Table` primitives (TableHeader/TableBody/
  TableHead/TableCell) — DataTable covers tenants; audit feed keeps its bespoke kit-Table form
  (sticky header, LTR-pinned emails, `pl.colAction/colOrg/colActor/colTime` all defined).

### B3 — Chart unification
- `src/lib/chart-config.ts` present: `CHART_TOKENS` (`var(--chart-1…5)`), `chartToken()`,
  `buildChartConfig()`, `perEntryConfig()`. Tokens defined in `globals.css` light+dark.
- `overview-view.tsx`: 2 ChartContainers (flow AreaChart + channels donut) + 2 StatCard
  sparklines (`convSpark`/`leadsSpark` via `ui-bits.tsx` StatCard `spark` prop).
- `analytics-view.tsx`: 4 ChartContainers (growth LineChart, leads-by-status donut with kit
  ChartLegend + centered total, resolution-rate RadialBar gauge with null-safe "—",
  most-active-agents horizontal BarChart top-5) + 2 StatCard sparklines.
- DOM proof (OWNER persona, EN): overview `data-chart`=4, analytics `data-chart`=6 (≥6 AC),
  donut sectors + radial background-sector + bar rectangles render; AR (`dir=rtl`) renders the
  same with Arabic labels/legend; console clean. Zero raw Recharts outside `ui/chart.tsx`
  wrappers (all recharts imports are inside ChartContainer).
- No indigo/blue hex anywhere in chart configs — tokens only.

### B3b — DataTable consolidation
- `shared/data-table.tsx` is the single implementation (no copies). Consumers: **8 files**
  (≥7 AC) — `billing-view`, `platform-view` (tenants), `settings/audit-tab`, `settings/security-tab`
  (sessions), `analytics-view` (agents), `agents/source-table` (knowledge sources),
  `leads-table`, `appointments-view`. `rg -l "data-table" src/components/app` = 8.
- Backward-compatible API untouched; sorting/aria-sort, row click, sticky header, skeleton
  loading, error/empty states all present in the shared component.
- TooltipProvider: ONE global provider in `app-shell.tsx` (no per-component duplicates remain).
- Notifications popover: overflow guards present (`overflow-hidden rounded-b-md` row-tint clip +
  `max-w-[calc(100dvw-1.5rem)]` viewport guard) — the recorded defect is fixed in-tree; not broken.

## Verify (exact)

- `bun run lint` → **0 errors, 21 warnings** (all pre-existing: scripts/registry `no-console`,
  `layout.tsx` custom-font, `security-tab` exhaustive-deps, `view-error-boundary` console —
  none from the touched file).
- `bun run typecheck` → exit 0.
- `bun run test` → **36 files passed | 1 skipped (37)** · **349 passed | 2 todo (351)** · 0 failures.
- Browser (agent-browser, :3000): PLATFORM persona — platform tenants DataTable search
  "zzzznomatch" → "لا توجد نتائج مطابقة" + **"مسح"** button (raw key gone), click restores rows;
  EN → "No matching results" + "Clear". OWNER persona — overview + analytics charts render EN+AR
  (`dir=rtl` mirror), sparklines/donut/gauge/bar present; auth page shows kit InputGroup fields.
  Console: 0 errors, 0 missing-key warnings. Screenshots: /tmp/r1-ar-clear-key.png,
  /tmp/r1-en-clear-key.png, /tmp/r1-en-analytics-owner.png, /tmp/r1-ar-analytics.png,
  /tmp/r1-ar-inbox.png.

## Load-validate skip reason

Pure UI-composition/dict-key change; no endpoint, data-path, memory or hot-path change.

## Scope items NOT completed (honest)

- None. Every scope item verified present or fixed. Notes: settings tabs contain no search
  fields (form Inputs only) — nothing to adopt there; contacts table intentionally stays on
  kit Table primitives (not in the B3b migration list); "shared SearchInput" abstraction from
  the original B1 record is not in the tree (per-view inline InputGroups instead) — adoption
  ACs met either way, left untouched to keep the minimal diff.

## Regression risks noticed in adjacent code (report-only, not fixed)

1. `settings/security-tab.tsx:154` — `useMemo` dep-array warning (`revokeM.isPending`,
   `revokeM.variables` listed unnecessarily). Pre-existing lint warning; harmless but noisy.
2. `ui-bits.tsx` StatCard sparkline renders inside `[data-chart]`, but the overview DOM counted
   4 `data-chart` nodes while 2 sparkline areas also render — the sparkline ChartContainer
   instances share/inherit the wrapper in some conditions; cosmetic counting nuance only, all
   charts verified rendering.
3. `inbox-list-pane` rows: with `ContextMenuTrigger asChild` → `Item asChild` → `button`, the
   final DOM button carries `data-slot="context-menu-trigger"` (Slot merge order), so
   `[data-slot=item]` queries won't match the row root even though the Item anatomy renders.
   If any future code/E2E targets `[data-slot=item]` on inbox rows it will miss them.
4. Demo nav label drift: sidebar "Platform staff" (EN) button while the persona header says
   "Platform staff" — consistent; no action needed. (info only)
