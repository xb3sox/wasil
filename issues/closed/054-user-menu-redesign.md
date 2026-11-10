---
id: ISSUE-054
name: "User-menu redesign — deduplicate links, minimal identity header (account actions only)"
labels: [ux, design, refactor, epic-EP9]
depends_on: [ISSUE-053, ISSUE-052]
milestone: EP9
status: closed
---

# ISSUE-054 — User menu redesign: shadcn-idiomatic minimal account menu

## Summary

Direct user feedback on the post-ISSUE-053 menu: *"it has a lot of details in
the menu and its duplicated some links. please redesign it with shadcn
components in best way."* Audit confirmed both complaints; the menu was
redesigned around the shadcn-idiomatic principle for apps **with a sidebar**:
the account menu holds identity + account-scoped actions only — app navigation
lives in the sidebar and is never duplicated. Implemented by the designer
agent (frontend-styling-expert), Task ID 2.

## Audit findings → fixes (`app-shell.tsx`, user dropdown only)

| # | Problem | Fix |
|---|---|---|
| 1 | 🔴 **Duplicated links**: menu carried "Help Center" and ADMIN-gated "Settings" items — both already sidebar nav items (`NAV_ITEMS` `help` / `settings`); two surfaces to keep in sync | Both items removed. Sidebar remains the single source of navigation; the menu comment records the desync rationale |
| 2 | 🔴 **Detail overload**: identity block crammed 6 pieces — avatar, name, email, role badge, platform-admin badge, active-org row | Header reduced to the canonical shadcn user-nav identity: avatar(40) + name + email. Role is visible in Settings → Members; org in the sidebar org-switcher chip; the F-11 "staff looks identical" concern is superseded by this explicit user decision (noted in code comment) |
| 3 | Width/content mismatch after slim-down | `w-60` → `w-56` (canonical user-nav width); stale "15rem" collision comment corrected |
| 4 | Identity header felt cramped without the badge rows | `DropdownMenuLabel` `className="py-2"` for breathing room |
| 5 | Orphaned import after org-row removal | `Building2` removed from lucide imports (`rg` verified 0 remaining usages in file) |

## Deliberately preserved (hard-won, do not regress)

- **Sign-out `onSelect` chain byte-identical** — ISSUE-053 keyboard fix (Radix
  fires select for pointer AND keyboard), full cache/state clear on logout.
- **Trigger chip untouched** — named `aria-label` (includes the name), rotating
  chevron, `hidden sm:block` visible name.
- **Inline `<span dir="ltr">` email pattern** — an LTR *block* inside the RTL
  menu resolves its own `text-align:start` to the LEFT edge (opposite the
  name); inline span keeps LTR glyph order while aligning to the menu's start
  edge. Kept with its full WHY-comment.
- **`align="end"` + `collisionPadding={8}`** — correct mirrored alignment and
  small-screen edge safety.
- i18n `helpCenter` key left in dictionaries (now unused; harmless, minimal
  diff). `Info`, `Settings`, `Badge`, `can`, `activeRole` imports all retained —
  each still used elsewhere (notif icons, NAV_ITEMS, org switcher, banner CTA).

## Final menu surface

```
┌────────────────────────────┐
│ [Avatar 40] عبدالله الراشد │
│             demo@wasil.ai  │
├────────────────────────────┤
│ ⏻ تسجيل الخروج / Sign out  │  ← destructive, below separator
└────────────────────────────┘
```

## DoD evidence

- `bun run lint` → **0 errors** (5 pre-existing warnings, untouched files).
- `bunx tsc --noEmit` → **exit 0**.
- `bun run test` → **139 passed + 2 todo (141)** = baseline.
- `curl /api/health` → `{"ok":true,"service":"wasil-ai","checks":{"db":"up"}}`.
- agent-browser (owner, AR): menu = identity + separator + تسجيل الخروج —
  zero duplicated links; a11y tree shows only `menuitem "تسجيل الخروج"`.
- Keyboard: Escape closes the menu (0 menuitems after press).
- EN: mirrored LTR, "Sign out"; sidebar keeps Help Center + Settings (nav not
  lost, just de-duplicated from the menu).
- Mobile 390×844: avatar-only chip, menu sits clear of the viewport edge
  (collisionPadding), no horizontal overflow.
- Golden path: Sign out → session cleared → public landing, logged-out state.
- Zero console page errors on every checked surface.
