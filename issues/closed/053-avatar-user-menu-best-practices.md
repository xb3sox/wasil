---
id: ISSUE-053
name: "Avatar & user-menu best practices — registry audit, keyboard sign-out fix, gated Settings item, collision padding"
labels: [bug, ux, a11y, epic-EP9]
depends_on: [ISSUE-052, ISSUE-047]
milestone: EP9
status: closed
---

# ISSUE-053 — Avatar & its menu: shadcn registry audit + composition best practices

## Summary

Follow-up to ISSUE-052: "see the shadcn avatar component, check best practices
of the avatar **and its menu**, fix all issues and gaps." Two parts: (1) audit
the kit files against the live shadcn registry, (2) fix composition gaps in the
header user menu that hosts the avatar.

## Part 1 — registry audit (`new-york-v4`, fetched 2026-11-10)

| Kit file | Verdict |
|---|---|
| `src/components/ui/avatar.tsx` | Byte-identical to the latest registry **except** our deliberate RTL fix on `AvatarBadge` (`right-0` → `end-0` — physical `right` would pin the badge to the same screen side in RTL). Kit is **ahead** of the registry; no refresh. |
| `src/components/ui/dropdown-menu.tsx` | Identical except 9 deliberate RTL fixes (`pl/pr/ml/mr/left` → `ps/pe/ms/me/start`, `rtl:-scale-x-100` on the sub-trigger chevron). Kit **ahead**; no refresh. |

Registry files ship physical CSS utilities that never flip in RTL — the
program's standing rule (re-audit after every `shadcn@latest` update) caught
exactly these; our copies keep the logical utilities.

## Part 2 — user-menu composition gaps → fixed (`app-shell.tsx`)

| # | Gap | Fix |
|---|---|---|
| 1 | 🔴 **Keyboard-only users could not sign out**: `onClick` on a Radix `role="menuitem"` does not fire for Enter/Space (only `onSelect` does) | Sign-out moved to `onSelect` — Radix fires select for pointer AND keyboard. Verified live: keyboard open → arrows → Enter signs out |
| 2 | Trigger missing `type="button"` (org-switcher sibling already had it) | Added |
| 3 | Accessible name was just "User menu" — on mobile the visible name is hidden, so SR users never heard whose menu it is | `aria-label` now includes the name: "قائمة المستخدم — نورة القحطاني" / "User menu — …" |
| 4 | Chevron did not react to open state (org-switcher chip rotates) | `group` + `group-data-[state=open]:rotate-180` |
| 5 | Destructive Sign out sat directly under Help with no divider | `<DropdownMenuSeparator />` before the destructive item |
| 6 | No path to Settings from the account menu; adding it ungated would dead-link for support/viewer roles | New **ADMIN-gated** Settings item using the sidebar's own `can(activeRole, "ADMIN")` gate |
| 7 | Fixed-width menu could touch viewport edges on small screens (Radix default collision padding 0) | `collisionPadding={8}` on `DropdownMenuContent` |
| 8 | Mobile hamburger `Menu` icon visible to AT inside an already-labeled button | `aria-hidden` |

## Out of scope (deliberate)

Keyboard-shortcut hints (⇧⌘Q etc.) — none are wired globally; showing hints
without handlers would be dishonest UI. Org-switcher menu untouched (single-org
demo hides it; composition already conforms).

## DoD evidence

- `bun run lint` → **0 errors** (5 pre-existing warnings, untouched files).
- `bunx tsc --noEmit` → **exit 0**.
- `bun run test` → **139 passed + 2 todo (141)** = baseline.
- `curl /api/health` → `{"ok":true,"service":"wasil-ai","checks":{"db":"up"}}`.
- Registry diff: avatar 1 deliberate RTL deviation; dropdown-menu 9 — all
  logical-utility upgrades, documented above.
- agent-browser (owner, AR): menu shows identity row + Help + **الإعدادات** +
  separator + destructive Sign out; chevron rotated while open.
- Keyboard: focus trigger → Enter opens → ArrowDown/Enter navigates to
  `?view=settings`; repeat flow onto Sign out → logged out (public landing).
- Role gate: support agent (نورة القحطاني) menu has **no** Settings item; AR
  sidebar equally hides it.
- EN: menu flips to LTR, localized labels, gate holds. Mobile 390×844: menu
  sits 8px off the viewport edge, avatar-only chip keeps the named aria-label.
- Zero console errors on every checked surface.
