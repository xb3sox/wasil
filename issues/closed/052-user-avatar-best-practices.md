---
id: ISSUE-052
name: "User avatar best-practice review — AR initials fix, grapheme/email-safe derivation, size-scaled typography"
labels: [feature, ux, epic-EP9]
depends_on: [ISSUE-047, ISSUE-049]
milestone: EP9
status: closed
---

# ISSUE-052 — User avatar best-practice review & polish

## Summary

User asked to "review the user Avatar and make it better following best
practices". Reviewed the shared initials `Avatar` (`src/components/shared/ui-bits.tsx`)
and all 9 call surfaces: header user-menu trigger, user-menu identity row,
inbox conversation list / thread header / lead panel, settings members list &
pending invites, leads list & detail sheet.

## What was already right (kept)

- shadcn/Radix `Avatar` primitives with fallback-first rendering (no image flash).
- Curated dark oklch palette — white initials ≥ 4.5:1 contrast — with gradient
  depth via `color-mix` and an inset highlight ring (ISSUE-047 work).
- Deterministic per-name color hash.
- Chip-style menu trigger: border + card bg + shadow (visible affordance),
  `focus-visible` ring, ≥ 44 px touch target, `aria-label`.
- Identity row: name + inline-LTR email (RTL alignment lesson kept), role +
  platform-staff badges, destructive sign-out separated.

## Gaps found → fixed

| # | Gap | Fix |
|---|---|---|
| 1 | Arabic definite article polluted initials: "عبدالله **ال**راشد" → "عا" (meaningless alef-lam) | Strip Arabic "ال" from 3+ letter words before taking the letter → "عر". Latin "Al…" names untouched; verified live: نش، سد، رع، خش، لش، مو، رر، فم، عا |
| 2 | `w[0]` UTF-16 code-unit access splits surrogate pairs (emoji/rare scripts render half a glyph) | Grapheme-safe `Array.from` code points → "user 🦄" yields "U🦄" |
| 3 | Emails swallowed "@…" junk: "sara@wasil.ai" → "S@"-class output | Derive from the local part split on `. _ -` → "sara.w@…" → "SW" |
| 4 | Fixed `text-xs` at every size (32–44 px call sites) — undersized at 44 px | Numeric `size` prop (px) + proportional font (0.35×, min 10 px), explicit width/height style; call sites migrated to `size={36/40/44/32}` |
| 5 | `aria-hidden` only on the fallback span | Moved to the root mark — decorative by contract (every call site shows the name as visible text); `AvatarImage` gains `referrerPolicy="no-referrer"` |
| 6 | Trigger chevron not marked decorative | `aria-hidden` added |

## Out of scope (deliberate)

- Widget/agent avatar (`avatarInitial` in widget config, `chat-client`, `widget.js`) —
  a separate merchant-configurable branding system, not the user avatar.
- Chat bubble `MessageAvatar` (bot/user role icons in conversations).

## DoD evidence

- `bun run lint` → **0 errors** (5 pre-existing warnings, untouched files).
- `bunx tsc --noEmit` → **exit 0**.
- `bun run test` → **12 files passed, 139 tests + 2 todo (141)** = baseline.
- `curl /api/health` → `{"ok":true,"service":"wasil-ai","checks":{"db":"up"}}`.
- Derivation unit sanity (bun): عبدالله الراشد→عر · Sara Wilson→SW ·
  sara.wilson@wasil.ai→SW · user 🦄→U🦄 · Alaska John→AJ (Latin "Al" kept) ·
  الراشد→ر · empty→"?".
- agent-browser (owner login): header trigger shows "عر" (crop before/after);
  user-menu identity row 40 px "عر" + badges; EN mode keeps "عر" in LTR; Team
  tab shows per-member initials with distinct colors; Leads list shows لش/مو/
  رر/فم/عا; mobile 390×844 avatar-only chip, layout holds — **zero console
  errors on every surface**.
