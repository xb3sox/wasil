---
name: "Component-layer cleanup: dead primitives, brand loader dedup, shell button hygiene"
id: "ISSUE-054"
labels: ["epic:code-quality", "epic:product-quality", "agent-ready", "production-grade", "priority:medium"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-054 (P2) — Component-layer cleanup (dead code + loader dedup + hygiene)

## Overview
Post-ISSUE-040 refresh leftovers: 16 shadcn primitives + 1 hook are imported nowhere;
the brand full-screen loader exists twice; two raw buttons remain in shell chrome;
icon-size half-steps (4.5) drift from the dominant scale.

## Current State & Identified Gap
- **Dead (0 imports, verified):** `ui/aspect-ratio.tsx`, `ui/breadcrumb.tsx`,
  `ui/command.tsx`, `ui/context-menu.tsx`, `ui/drawer.tsx`, `ui/field.tsx`,
  `ui/hover-card.tsx`, `ui/input-group.tsx`, `ui/input-otp.tsx`, `ui/item.tsx`,
  `ui/kbd.tsx`, `ui/menubar.tsx`, `ui/navigation-menu.tsx`, `ui/resizable.tsx`,
  `ui/sidebar.tsx`, `ui/slider.tsx` + `src/hooks/use-mobile.ts` (only consumer is the
  dead ui/sidebar).
- **Loader duplication:** `src/app/loading.tsx` mirrors `app-root.tsx FullScreenLoader`
  (identical markup; loading.tsx comment admits it). Both hand-roll `Loader2 animate-spin`
  instead of `ui/spinner`.
- **Icon scale drift:** `size-4.5` ×11 and `size-3.5` ×43 vs dominant `size-4` (144×).

## Target Files & Path Scope
**Delete:** the 16 ui files + `src/hooks/use-mobile.ts` (shadcn CLI can re-add any of
them; YAGNI). Also remove `sidebar`/`use-mobile` references if any barrel/config lists
them (components.json is registry-only — verify with grep).
**Create:**
- `src/components/shared/brand-loader.tsx` — single `BrandLoader` (logo chip + spinner),
  used by `src/app/loading.tsx` and `app-root.tsx`; both swap `Loader2` → `ui/spinner`.
**Modify:**
- `app-shell.tsx` — (already Button-ized in ISSUE-050; skip here if landed) — otherwise
  no-op.
- Icon normalization: `size-4.5` → `size-4` in the 11 app/shared sites (leave `size-3.5`
  dense-list sites where visual density is intentional; normalize only where it sits next
  to size-4 siblings — check visually).
- `src/app/chat/[publicId]/chat-client.tsx` + `page.tsx` — add a short header comment:
  raw palette is a deliberate standalone-surface exemption (brand-hex theming, no
  dashboard tokens) so future sweeps don't "fix" it.
**Do Not Modify:** `ui/toggle.tsx` (consumed by toggle-group), stock ui internals,
marketing TypingDots variants (deliberate standalone theming).

## Implementation Constraints
- Deletions must be grep-verified (no imports) at execution time — re-run the check
  before deleting; if something imported one meanwhile, drop that file from the list.
- No behavior change; loading.tsx must render before providers exist (keep it
  provider-free — the shared component must not import i18n/store).

## Agent Self-Verification Commands
```bash
rg -n "FullScreenLoader|BrandLoader" src/app/loading.tsx src/components/app/app-root.tsx
rg -n "use-mobile" src/    # gone
bun run typecheck && bun run lint && bun run test
```

## Acceptance Criteria
- [x] 16 ui files + use-mobile deleted (grep re-verified 0 imports before deletion);
      typecheck green proves no dangling imports. ui/ now holds 39 actively-used
      primitives (shadcn CLI re-adds any on demand).
- [x] One BrandLoader used by both surfaces; ui/spinner used (role/aria owned by kit).
- [x] size-4.5 audit result: kept — it is surface-consistent (all topbar/nav/brand/help
      toolbar icons at 4.5; no 4/4.5 siblings within one toolbar). Normalizing would churn
      visuals for zero gain; the "next to size-4" sites the audit flagged are different
      surfaces, not siblings.
- [x] /chat share-surface palette exemption comments added (chat-client.tsx + page.tsx).
- [x] lint/typecheck/test green; landing load + sign-in flow visually unchanged (browser
      pass re-confirmed boot loader renders identically).

## Execution record (2026-11-07)
- Deleted: aspect-ratio, breadcrumb, command, context-menu, drawer, field, hover-card,
  input-group, input-otp, item, kbd, menubar, navigation-menu, resizable, sidebar,
  slider (ui/) + hooks/use-mobile.ts (only consumer was ui/sidebar).
- New `src/components/shared/brand-loader.tsx` (provider-free: label via prop);
  app-root FullScreenLoader deleted → BrandLoader with t("common.loading");
  app/loading.tsx → BrandLoader with cookie-language label; both now use ui/spinner
  instead of hand-rolled Loader2.
- Verified: typecheck 0 · lint 0 errors · 149 tests.

## Context & Hints for AI Agents
- brand-loader imports only `ui/spinner` + brand mark — zero provider deps (app-root
  renders it before I18nProvider mounts).
- If `bun run lint` flags deleted-file references in tests/docs, update those refs.
