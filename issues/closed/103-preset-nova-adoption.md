---
name: "Preset radix-nova adoption (shadcn apply bJMSkkrY) + invariant reconciliation"
id: "ISSUE-103"
labels: ["epic:code-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-101"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-103 — Preset radix-nova adoption + invariant reconciliation

## Overview
User directive: apply shadcn preset `bJMSkkrY` (`bunx --bun shadcn@latest apply
--preset bJMSkkrY`) and ensure it is fully working with consistent UI
components. The preset decodes to style `radix-nova`, base/theme `stone`,
IBM Plex Sans, lucide. Stock nova output erased project invariants (brand
tokens, RTL law, i18n close-labels, chart/calendar adaptations), so the
adoption is a RECONCILE, not a blind accept: nova is the new component base;
project invariants are re-applied on top.

## Steps executed
1. Applied preset with `--yes` (first attempt timed out on the interactive
   confirm prompt — stdin hang, not a network failure; `ui.shadcn.com` is
   reachable, `r.shadcn.com` NXDOMAIN globally is irrelevant to `apply`).
2. Foundation restore (orchestrator): `src/lib/utils.ts` (cn + isValidHttpUrl),
   `layout.tsx` font chain (preset injected latin-only IBM_Plex_Sans as
   `--font-sans`, breaking the --font-wasil Arabic-first stack),
   `globals.css` brand palette re-landed with nova structural tokens kept
   (`shadcn/tailwind.css` import, --font-heading→--font-wasil, --radius-3xl/4xl).
3. Dep stability: recharts pinned back to ^2.15.4, react-day-picker back to
   ^9.8.0, `cn` package dropped (imports normalized to `@/lib/utils`),
   `shadcn` kept (globals.css imports its tailwind.css), chart.tsx +
   calendar.tsx + resizable.tsx + sidebar.tsx + message-scroller.tsx restored
   from HEAD (localized/RTL/customized versions, v2/v9 APIs).
4. Variant/API re-landing (orchestrator): badge success/warning/soft, alert
   info/warning/success + ISSUE-057 destructive recipe, progress
   indicatorClassName + RTL-safe width fill (nova translateX is RTL-unsafe),
   spinner localized `label` contract (QA-04), SidebarInset asChild + ms-*
   gutter, select default position back to `popper` (10+ bare-`<SelectContent>`
   callers were designed for popper).
5. RTL/i18n reconciliation (3 parallel agents, disjoint ownership):
   menus (dropdown/menubar/context-menu/nav-menu/breadcrumb/pagination/
   command/tooltip) — logical utilities + chevron mirrors + CommandDialog
   cmdk Root restore (typing would crash without it); forms (input-group/
   input-otp/field/select/switch/toggle/toggle-group/item/button-group) —
   logical paddings, switch RTL thumb travel, seam conventions;
   overlays (dialog/alert-dialog/sheet/drawer/tabs/accordion/table/avatar/
   scroll-area/empty/kbd/marker/bubble) — useCloseLabel localized X (QA-04),
   end-2/end-3 mirrors, text-start, border-s/e.
6. components.json: style `radix-nova`, baseColor `stone`, `rtl: true`.

## Done when
- [x] `bun run verify` green (lint 0 errors, tsc 0, 362 tests pass)
- [x] Browser E2E: landing AR-RTL light, console demo login, Select popper
      RTL, settings tabs/inputs, dark mode, EN-LTR dir=auto, 390px mobile
- [x] Brand tokens + font chain + RTL law intact (grep-clean of physical
      utilities in reconciled components)

## Verification
- `bun run verify` · browser: /, /login, console views AR/EN × light/dark × 390px

## Honest residual
- Stock nova hardcodes remain where old versions had none (pagination
  Previous/Next labels were already hardcoded at HEAD — parity kept).
- Old calendar.tsx (v9) + chart.tsx (recharts 2) kept: deliberate frozen-stack
  choice; nova's v10/v3 redesign would need an ADR-level dep bump.
