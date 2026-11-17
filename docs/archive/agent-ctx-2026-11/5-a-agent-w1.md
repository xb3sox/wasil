# Task 5-a — Sidebar kit migration (app shell → official shadcn/ui Sidebar)

Agent: W1 · Task ID: 5-a · Wave 5 shell modernization (sidebar-07 pattern)

## What shipped

Hand-rolled fixed-width `<aside>` (desktop `hidden w-60 … lg:block`) + hand-wired mobile
`<Sheet>` replaced by the kit: `SidebarProvider` (controlled from the zustand store) +
`Sidebar collapsible="icon"` + kit header/content/footer + `SidebarInset`. Desktop collapses
to an icon rail with kit tooltips; mobile uses the kit's built-in Sheet driven by the SAME
store flag; ⌘B/ctrl+B toggle comes free from the provider.

## Files changed (line ranges are post-edit)

### 1. src/components/ui/sidebar.tsx (kit — audit + surgical fixes)
- L56–91 `SidebarProvider`: added optional controlled **`openMobile`/`onOpenChangeMobile`**
  (mirrors the existing `open`/`onOpenChange` pattern; internal state kept as fallback).
  WHY (spec §6): the kit's mobile Sheet is otherwise fed by internal-only `openMobile`, so
  the store could never open/close the drawer — navigation could not close it. With both
  states wired to one store flag, desktop false = collapsed rail, mobile false = drawer
  closed, and store `navigate()` (which resets `sidebarOpen`) closes the drawer as before.
- L175–191 + L224–229 `Sidebar`: added optional **`mobileTitle`/`mobileDescription`** props
  consumed by the mobile branch's sr-only `SheetHeader` (defaults keep kit copy). WHY: the
  kit hardcodes English "Sidebar" / "Displays the mobile sidebar." as the dialog a11y text —
  AR users now get localized values from the host.
- L304–307 `SidebarTrigger`: `PanelLeftIcon` gained **`rtl:-scale-x-100`** (the glyph implies
  the rail's physical side; mirrors in AR where the rail docks right).
- L337–353 `SidebarInset`: added **`asChild`** (Slot) so the host keeps its semantic
  structure (`<header>` OUTSIDE `<main>`; kit default renders `<main>` around the topbar).
- L517–521 `outline` variant: `hsl(var(--sidebar-border))` / `hsl(var(--sidebar-accent))`
  → **`var(--sidebar-border)` / `var(--sidebar-accent)`** — this repo's tokens are oklch, so
  the `hsl()` wrapper produced invalid CSS and silently dropped the shadow ring.

### RTL/logical audit result (mandatory list)
- **Already logical in this repo's kit** (verified, no change): `SidebarGroupAction end-3`,
  `SidebarMenuAction end-1`, `SidebarMenuBadge end-1`, `SidebarMenuSub border-s px-2.5 +
  translate-x-px rtl:-translate-x-px`, `SidebarMenuSubButton -translate-x-px
  rtl:translate-x-px`, `SidebarMenuButton text-start` + `group-has-…:pe-8`,
  `SidebarInset ms-0/ms-2` (inset), sheet close button `end-4` (sheet.tsx).
- **Side-conditional physical — correct by design, KEPT** (they pair with the explicit
  `side` prop the host passes per-language; converting them to logical utilities would
  double-flip): container `left-0`/`right-0` + offcanvas `left-[calc(…*-1)]`/
  `right-[calc(…*-1)]` (L260–263), rail border `group-data-[side=left]:border-r
  group-data-[side=right]:border-l` (L267), gap `group-data-[side=right]:rotate-180` (L251),
  SidebarRail `-right-4`/`left-0`/`-right-2`/`-left-2` (all `data-side`-conditioned).
- **Symmetric centering — correct in both dirs, KEPT**: SidebarRail `-translate-x-1/2`,
  `after:left-1/2`; `transition-[left,right,width]` (transitions the side-conditional props).
- **Fixed here**: trigger icon `rtl:-scale-x-100` (above). Kit `TooltipContent side="right"`
  default is mirrored from the HOST (no kit edit needed): `SidebarMenuButton tooltip` accepts
  a TooltipContent props object, and sidebar-nav passes
  `side: lang === "ar" ? "left" : "right"` so an AR right-edge rail pops tooltips leftward.
- Host `Sidebar side={lang === "ar" ? "right" : "left"}` mirrors the old Sheet logic; nothing
  double-flips (physical utilities are gated on `data-side`, not on `dir`).
- Not rendered by the host (left untouched, noted): `SidebarRail` hardcoded English
  aria-label/title; kit `SidebarTrigger` sr-only "Toggle Sidebar" span — host passes
  `aria-label={t("a11y.toggleSidebar")}` which wins for the accessible name.

### 2. src/components/app/shell/sidebar-nav.tsx (full rewrite, ~107 lines)
- Kit primitives: `SidebarGroup` + `SidebarGroupLabel` + `SidebarGroupContent` +
  `SidebarMenu` + `SidebarMenuItem` + `SidebarMenuButton` (`isActive`,
  `tooltip={{ children: t(item.labelKey), side: … }}`, localized + mirrored).
- KEPT: `<nav aria-label={t("a11y.mainNav")}>` landmark wrapping the groups;
  `aria-current="page"` on the active item; NAV single-source prop contract
  (items/view/onNavigate/unreadEscalations) untouched; agent-detail→agents active rule.
- Badge: kit **`SidebarMenuBadge`** (end-edge, warning-tinted pill via className, count via
  fmtNumber with 9+ clamp) + a collapsed-only warning pip (`absolute end-0.5 top-1 …
  hidden group-data-[collapsible=icon]:block`, aria-hidden) so the unread signal survives
  icon collapse. In the mobile drawer (no collapsible anchor) exactly the expanded rendering
  shows.
- **Decision: start-edge accent bar DROPPED** in favor of the kit's isActive treatment
  (`bg-sidebar-accent` + font-medium) for kit consistency, per spec allowance.
- Layout-only className on the button: `h-11 sm:h-10` preserves the app's 44px mobile touch
  target and desktop density (kit default h-8 violates the 44px rule; icon-collapse kit
  `size-8!` still wins). Icon gets NO sizing class (kit `[&>svg]:size-4`).

### 3. src/components/app/shell/usage-card.tsx
- L1–10 comment, L40 `HIDE_ON_RAIL = "w-full group-data-[collapsible=icon]:hidden"`,
  L43/L59/L68 all three roots: `mx-3 mb-4 …` → `w-full …` (SidebarFooter p-2/gap-2 owns the
  spacing) + hidden on the icon rail (spec's "hide" option — the topbar trial/quota banner
  still signals quota pressure in rail mode). Logic/queries untouched.

### 4. src/components/app/app-shell.tsx
- L8–17/L21: imports — Sheet/Menu out, kit primitives in. L78: stale comment lg→md.
- L236–405: return block — `SidebarProvider` (`open/onOpenChange` + `openMobile/
  onOpenChangeMobile` → store; `style {--sidebar-width: 15rem}` = old w-60;
  `className="h-dvh overflow-hidden bg-background"` preserves the app-frame) wrapping:
  skip link (verbatim) → `Sidebar side={lang==="ar"?"right":"left"} collapsible="icon"
  mobileTitle={t("a11y.mainNav")} mobileDescription={t("shellfix.sidebarSheetDesc")}` with
  `SidebarHeader` (CSS-swapped pair: expanded brand+OrgSwitcher / rail-only compact
  BrandMark 26px) + `SidebarContent` (SidebarNav) + `SidebarFooter` (UsageCard + legal
  links, both rail-hidden) → `SidebarInset asChild` (topbar + TrialBanner + main) →
  CommandPalette. ALL queries, handlers, effects, guards byte-identical (L34–235 untouched
  except one comment word).
- Topbar: kit `SidebarTrigger` on ALL breakpoints (`size-10`, aria-label/title =
  `t("a11y.toggleSidebar")` — existing core.ts key) replaces the lg-only hamburger; mobile
  brand + page-context title move from `lg:hidden` to `md:hidden` (kit mobile breakpoint
  is 768px — this also FIXES the old dead zone where 768–1024px had no sidebar and no
  hamburger). Skip link target `#main-scroll` preserved on the inner scroller (SidebarInset
  asChild keeps `<header>` outside `<main>`).

### 5. src/lib/i18n/dicts/shellfix.ts
- ONE new key, both langs, key-parity kept (ar L13 / en L22):
  - `shellfix.sidebarSheetDesc` — AR: `"يعرض قائمة التنقل الجانبية"` ·
    EN: `"Displays the navigation sidebar"` (sr-only dialog description of the kit's mobile
    Sheet; the title reuses existing `a11y.mainNav`).
- Reused existing keys only otherwise: `a11y.mainNav`, `a11y.toggleSidebar`,
  `a11y.skipToContent`, nav/group/usage/landing keys. The ⌘B Kbd hint in the ⌘K palette
  footer was SKIPPED — command-palette.tsx is outside my ownership (zero-edit escape clause).

## Store semantics (documented behavior)
`sidebarOpen` is now the kit's single open state via controlled props (store untouched):
- desktop: false = collapsed icon rail (NOT hidden), true = 15rem expanded;
- mobile: false = drawer closed, true = drawer open (kit Sheet, AR = right side);
- consequence of UNCHANGED `navigate()` (sets `sidebarOpen: false`): every in-app
  navigation collapses an expanded desktop rail back to the icon rail, and the boot default
  is the rail. This is the spec-mandated semantic ("keep navigate behavior unchanged");
  flagging it for the orchestrator since it is a visible UX change — if undesired, the fix
  belongs in store.ts navigate() (outside my ownership).
- Kit still writes its `sidebar_state` cookie on desktop toggles (harmless; store rules).

## Checks (real output)
- `bunx tsc --noEmit` → no output, exit 0 (run twice, incl. after final comment tweak).
- `bunx eslint src/components/ui/sidebar.tsx src/components/app/app-shell.tsx
  src/components/app/shell/sidebar-nav.tsx src/components/app/shell/usage-card.tsx
  src/lib/i18n/dicts/shellfix.ts` → no output, exit 0.
- Server: dev server was mid-restart during early checks (curl 000), later `GET
  /api/health 200`, root page compiled fresh post-change (`GET / 200 in 12.1s (compile:
  11.5s)`) and served 200 repeatedly. Remaining dev.log noise is pre-existing:
  `instrumentation.ts` Edge Runtime warnings and an unrelated `ERR_INVALID_URL '//'`
  probe artifact — none reference my files. Did NOT run dev/build/test per task rules.
- Browser-verification NOT performed (not possible here) — orchestrator to verify visually:
  rail collapse/expand + ⌘B, tooltips in rail (AR mirrors left), AR↔EN side flip, mobile
  drawer open/close on navigate, badge/pip, usage-card hiding on rail.

## Gaps / risks (honest)
1. Desktop-rail-by-default + collapse-on-navigate (store semantic above) — intended per
   spec but a visible change; one-line future fix lives in store.ts.
2. Kit extensions beyond pure RTL audit (all flagged, backward-compatible): controlled
   `openMobile`/`onOpenChangeMobile`, `SidebarInset asChild`, `Sidebar mobileTitle/
   mobileDescription`. Each was the minimal way to satisfy spec §2/§6 without touching
   files outside ownership; kit defaults preserved for all of them.
3. `useIsMobile` renders the desktop branch on first paint (<768px flips after hydration);
   no visible flash because the desktop branch is `hidden md:block`, but sidebar children
   remount once on mobile after mount (all stateless presentation — verified).
4. Icon rail shows no usage/quota state (UsageCard + legal links rail-hidden by design);
   trial/quota banner in the topbar covers quota pressure. A compact rail indicator can be
   added later inside usage-card.tsx.
5. Unread count leaves the button's accessible name (kit badge is a sibling node, kit
   pattern; SR traversal still announces the number; rail pip is aria-hidden).
6. Old breakpoint parity shifted lg→md (sidebar now exists at 768–1024px where the old app
   showed nothing at all) — intentional fix; tablets see the icon rail.
7. SidebarRail (not rendered) keeps hardcoded English aria-label/title — future consumers
   should localize; nothing in the app renders it today.
