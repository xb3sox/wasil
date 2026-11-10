---
id: ISSUE-055
name: "Trigger redesign comparison — avatar-only user-menu trigger (drop name + chevron)"
labels: [ux, design, epic-EP9]
depends_on: [ISSUE-054, ISSUE-052]
milestone: EP9
status: closed
---

# ISSUE-055 — User-menu trigger: comparison → avatar-only

## Summary

User follow-up on the ISSUE-054 menu: *"what about removing the drop arrow and
name and just using avatar — do comparison and choose best option."* Four
trigger options were compared; **avatar-only** won on precedent, consistency,
and desktop/mobile unification. Implemented directly (single-button change),
design rationale recorded here.

## Comparison (decision record)

| Option | Pros | Cons |
|---|---|---|
| A. Chip — name + avatar + chevron (pre-055) | Max affordance | Name duplicates the menu header; chevron noise; visually a different species from the neighboring bare size-10 icon buttons |
| **B. Avatar-only** ✅ | **Canonical shadcn** (dashboard-01 `user-nav` is exactly this); ecosystem standard (Google, GitHub, Linear, Notion, Vercel — bare avatar, no chevron); topbar becomes four identical size-10 circular 44px targets; desktop finally matches what mobile already was | Slightly lower discoverability — mitigated: hover halo, `title={name}` tooltip, `data-[state=open]:bg-accent` pressed feedback, universal learned behavior |
| C. Avatar + chevron | Keeps dropdown cue | Half-measure no major product ships; chevron beside a face reads bolted-on |
| D. Name + avatar, no chevron | Visible identity on desktop | Redundant with menu header (extends the user's own "too many details" complaint); two species of trigger across breakpoints; biggest header footprint |

## Changes (`app-shell.tsx`, trigger only)

- Removed visible name `<span>` and `ChevronDown` + the `group` chip styling
  (`border bg-card/80 p-1 ps-2 shadow-xs`); trigger is now a `size-10
  rounded-full` ghost button holding the 36px avatar — 2px halo on hover.
- Open-state feedback replaces the rotating-chevron cue:
  `data-[state=open]:bg-accent`.
- `title={user?.name}` for hover discovery; the name-aware `aria-label`
  ("قائمة المستخدم — <name>") is unchanged — screen readers still hear whose
  menu it is even with nothing visible.
- `ChevronDown` import retained — org-switcher chip (line ~346) still uses it.

## Deliberately preserved

Menu content from ISSUE-054 untouched (identity + separator + destructive
sign-out); keyboard-safe `onSelect` sign-out chain; `align="end"` +
`collisionPadding={8}`; inline `dir="ltr"` email pattern.

## DoD evidence

- `bunx tsc --noEmit` → **exit 0**; `bun run lint` → **0 errors** (5
  pre-existing warnings, untouched files); `bun run test` → **139 passed +
  2 todo (141)** = baseline.
- `curl /api/health` → `{"ok":true,"service":"wasil-ai","checks":{"db":"up"}}`
  (dev server restored via `scripts/dev-watchdog.sh` after the previous
  instance died; watchdog v4.1 re-armed).
- agent-browser AR: topbar = 4 equal circular controls (avatar/bell/theme/lang
  in RTL order), no chevron; menu opens with identity + تسجيل الخروج.
- EN: mirrored LTR. Mobile 390×844: avatar-only trigger, menu edge-safe.
- Golden path (AR): login → avatar menu → تسجيل الخروج → logged-out landing.
- Zero console page errors on every checked surface.

## Ops note

The long-lived dev server died mid-verification (silent, no OOM at check time).
`scripts/dev-watchdog.sh` v4.1 (health loop + RSS guard + pre-warm) was
re-started detached and now owns the server lifecycle; verification resumed on
the watchdog-managed instance.
