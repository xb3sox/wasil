
## 2026-11-08 — executed (branch `feat/issue-047-shadcn-polish-wave`)

### Kit refresh (shadcn@latest, CLI 4.23.0)
- `bunx --bun shadcn@latest add avatar dropdown-menu input alert radio-group button input-group label textarea dialog --overwrite --yes` → 10 components at latest registry.
- Full-registry `--all` preview showed 54 overwrites + a Radix→Base-UI migration + 19 deps — **deliberately deferred** to a dedicated risk-assessed issue; this batch refreshes only the blast radius.
- Registry regressions caught & fixed (physical utilities / lost i18n):
  - `input-group.tsx`: re-applied logical `ps-2/pe-2`, `ps-3/pe-3`, `ms-/me-` negatives (RTL fix preserved).
  - `dropdown-menu.tsx`: `pr-2 pl-8`→`pe-2 ps-8` (Checkbox/RadioItem), `left-2`→`start-2` (indicators), `ml-auto`→`ms-auto` (Shortcut + sub-chevron), `data-[inset]:pl-8`→`ps-8`, chevron mirrored `rtl:-scale-x-100`.
  - `dialog.tsx`: close X `right-4`→`end-4`; restored localized `useCloseLabel` sr-only label (registry hardcoded "Close"); header `sm:text-left`→`sm:text-start`.
  - `alert.tsx`: restored `rtl:tracking-normal` on AlertTitle (Arabic letter-joining breaks under tracking-tight).
  - `avatar.tsx`: `AvatarBadge` `right-0`→`end-0`.
- Registry now imports `cn` from the standalone npm package in all 10 files → normalized back to `@/lib/utils` (app convention), removed the `cn` dependency.
- New capabilities gained: `AvatarBadge`/`AvatarGroup`, DropdownMenu `variant="destructive"`, Input/Textarea `aria-invalid` styles + `field-sizing-content`, Label flex layout.

### Avatar redesign (`ui-bits.Avatar`, 12+ call sites, zero API break)
- Gradient depth via `color-mix(in oklch …)` light/dark stops of the same curated palette (contrast ≥4.5:1 preserved) + inset `ring-white/20`.
- Optional `src` prop → `AvatarImage` with `AvatarFallback` still guaranteed.

### User menu (app-shell)
- Chip trigger: `border bg-card/80 shadow-xs` + `me-1` chevron.
- Content `w-60`, identity row (Avatar size-10 + name/email stack), F-11 RTL email fix kept verbatim, role/staff badges + org row kept.
- Sign out → `variant="destructive"` (red text/icon, destructive hover bg).

### Agent wizard
- Purpose step: hand-rolled `role="radiogroup"` buttons → real `RadioGroup`/`RadioGroupItem` cards (Radix arrow-key nav; pattern parity with persona selectors).
- Step validation error + create-failure card → shadcn `Alert variant="destructive"` (icon + title + description).
- Pending-source remove → `Button ghost size-icon` with destructive hover.

### Input sweep
- `help-view.tsx` search: raw `<input>` → shadcn `Input` (h-11 rounded-xl, start icon, clear button, webkit cancel hidden). Computed paddings verified symmetric 40/40 in AR-RTL and EN-LTR.
- `source-manager.tsx` hidden file input: **intentional keep** — no registry file-input exists; hidden-input + dropzone is the standard pattern.

### Evidence
- `bun run lint` → 0 errors (5 pre-existing warnings).
- `bunx tsc --noEmit` → exit 0.
- `bun run test` → 139 passed, 2 todo, 2 skipped (load-validate, file-upload route absent — ISSUE-015), 0 failures.
- `curl /api/health` → 200.
- Browser (agent-browser, AR-RTL + EN-LTR): avatar chip + dropdown screenshots (`/tmp/i047-ar-menu.png`, `/tmp/i047-en-menu.png`), wizard step 1 Alert (`/tmp/i047-ar-wiz-alert.png`), purpose RadioGroup (`/tmp/i047-ar-wiz2.png`), knowledge pending (`/tmp/i047-ar-wiz3.png`), persona (`/tmp/i047-ar-wiz4.png`), playground preview (`/tmp/i047-ar-wiz5.png`), help search (`/tmp/i047-ar-help-typed.png`), inbox avatars (`/tmp/i047-en-inbox.png`).
- Arrow-key nav: click SALES → `ArrowDown` → checked value `"APPOINTMENTS"` (eval proof).
- Console clean (only HMR/DevTools info); EN Sign out computed color = destructive lab(45.9 59.7 40.9).

### Result
- AC met. ISSUE-047 → closed.
