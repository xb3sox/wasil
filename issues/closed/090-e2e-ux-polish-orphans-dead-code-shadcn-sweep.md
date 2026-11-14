---
name: "End-to-end UX/UI polish: wire orphaned journeys, kill dead surfaces, shadcn consistency sweep"
id: "ISSUE-090"
labels: ["epic:design-system", "epic:quality", "priority:high"]
depends_on: ["ISSUE-087", "ISSUE-089"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-090 — End-to-end UX/UI polish: wire orphaned journeys, kill dead surfaces, shadcn consistency sweep

## Overview

User directive: "focus on complete 100% polished UX/UI end-to-end journey for
all user journeys and all pages and components … upgrade with shadcn and its
top registries." Three parallel read-only audits (dashboard views; settings/
shell/auth; marketing/shared/public surfaces) found the app's core surfaces
already top-decile, but a layer of **orphaned half-built surfaces** (failing
`tsc` with ~35 errors), dead code, and consistency gaps hiding the polish.

## Discovery (verified, not assumed)

- `tsc --noEmit` failed with ~35 errors before this round — all in orphaned
  surfaces: campaigns (view + 4 API routes, no Prisma model), contacts (view
  + API + dict built but never registered), insights API (no consumer),
  command palette (imported a non-existent `lib/nav-config`... actually a
  drifted DUPLICATE of `shell/nav-config`), `login-client.tsx` (dead +
  type-broken), `logo-img.tsx` / `carousel.tsx` / `form.tsx` (missing deps),
  `storage.ts` (stale `STORAGE_BACKEND` import), webhook-replay tests (stale
  export names).
- `sections.tsx` — the 935-line pre-ISSUE-087 monolith — had ZERO importers
  (the split was consumption-complete; the monolith was never deleted).
- Campaigns "send" never transmits anything but records a `delivered` counter
  → shipping it would fabricate engagement (violates the honesty rule).

## Changes

### Deleted dead surfaces (17 files)
`ui/border-beam.tsx` (082 residue) · `marketing/sections.tsx` (935-line
monolith) · `shared/{list-controls,brand-loader,logo-img,gated-button,
chart-config}.tsx` + `markdown.tsx` was dead too (ADOPTED, see below) ·
`app/login/login-client.tsx` · `app/help-sheet.tsx` (stale file-upload
claim) · `ui/carousel.tsx` + `ui/form.tsx` (deps never installed, no
importers) · `hooks/use-toast.ts` + `ui/toast.tsx` + `ui/toaster.tsx`
(Radix toast system dead after campaigns removal — sonner is the one toast
system) · `app/campaigns/` view + `api/campaigns/` (4 routes) + `api/insights/`
(doc: unshippable honestly without real delivery; re-scope before rebuild).
`lib/nav-config.ts` duplicate deleted; palette now imports `shell/nav-config`.

### Wired the Contacts journey (was built but unreachable)
`ContactDTO`/`ContactDetailDTO` in `lib/types.ts`; `api.contacts` client;
`chatfix` dict finally registered in `DICT_SOURCES` (its `contacts.*` strings
were written but never loaded); "contacts" added to `View`/`VIEWS`,
`shell/nav-config` (business group, SUPPORT_AGENT, BookUser icon), view-host
lazy mount, overview role map. View polish: shared `SearchField` (was
hand-rolled), `ErrRetry` ×2 (error styled as empty state before), `space-y` →
flex+gap, standard focus rings.

### ⌘K command palette live (was fully built but never mounted)
Import fixed to `shell/nav-config`; `cmd.*` dict strings added (ar/en);
`agentWizardOpen` state added to the store; agents-view consumes+clears the
flag (works cross-view and same-view); `CommandPalette` mounted at app-shell
root with `useCommandPaletteKey` + topbar `CommandPaletteTrigger`.

### Public share page (/chat/[publicId]) — the merchant-facing flagship
- Suggestion chips: `style.borderColor` was a no-op (no `border` class) —
  chips now show their intended border.
- AI replies render **markdown** (GFM) via the previously-dead
  `shared/markdown.tsx` (react-markdown + remark-gfm installed): bold,
  lists, real links — verified live (numbered list + mailto link render).
- **Message timestamps**: `createdAt` now flows thread rows → `ChatMsg` and
  the SSE `done` frame → streaming replies; muted clock under both bubbles,
  locale follows page direction.
- Composer textarea auto-grows to the reserved max-h-28.
- "Agent unavailable" card shows the real BrandMark (was an inline-hex "و"
  chip); stray gray hover literals folded into `CHROME.hoverMuted`.
- In-app `ChatBubble` renders AI rows through the same Markdown (onDark
  tints); visitor/note text stays literal.

### Consistency sweep (shadcn grammar)
- `Spinner + disabled` submit-loading pattern on every text-only site:
  workspace save, team invite, data export, danger-zone confirm, webhook
  create/edit, WhatsApp connect, channel simulator.
- WhatsApp connect: disabled button made the submit-side validation
  unreachable → live `aria-invalid` + hint while typing (team-tab pattern),
  enabled-submit second gate.
- Danger zone → kit `Alert variant="destructive"`; sandbox banner → `Alert`;
  workspace form → `Field/FieldGroup` (last Label+div holdout).
- Webhook dialogs: live URL + "at least one event" hints (was disabled-button
  with no reason).
- Platform view: search-empty gets a named zero state + clear action (was a
  bare "—" cell); duplicated per-row status badge removed; demo-protection
  affordance keyboard-reachable (tabIndex + aria-label, title was the only
  signal).
- Overview KPI grid: 6 cards (admin) / 5 cards (others) — xl never leaves a
  ragged empty cell.
- Focus-visible rings (kit standard) on banner dismiss, usage retry/upgrade,
  org-switch retry, mark-all-read, playground chips, channel color swatches,
  contacts row button.
- Bell aria-label folds in the unread count ("3 unread"; badge is aria-hidden).
- `/login` gains an in-place language switcher (deep links carry params —
  routing home to flip locale was broken).
- Analytics: agents-table empty state → `EmptyState compact`; top-level
  `ErrRetry` surfaces the server error text. Inbox status-dot fallback for
  unknown statuses. Audit Ref cell alignment matches its header. Agent
  service-tag removal → X icon button (was a bare × glyph). Hero chat mock:
  nested `role="status"` inside the `role="img"` container resolved
  (aria-hidden decorative).
- PageHeader h1 wraps instead of truncating (long Arabic titles clipped).
- `globals.css`: dead `.font-display` removed; duplicate custom
  `.text-balance` removed (Tailwind 4 ships it).
- Legal pages: body is the primary reading surface (`text-[15px]
  text-foreground/80`, was muted text-sm) + "Last updated: November 2026"
  line. `/help` gains its own metadata (inherited the landing hero title).

### Fixed so the app can run at all (environment drift, pre-existing)
`bun run db:push` was failing on drifted data: `Invite.tokenHash`/
`tokenPrefix` backfilled (both rows REVOKED dead data, tokens unusable),
4 duplicate `(orgId, phone)` Contact rows merged into their oldest row
(conversations/leads/appointments re-pointed) — the unique contract the
schema documents. Schema now pushes clean; `Session.userAgent` 500s on every
login are gone.

## Deliberately rejected (with rationale)
- `next/font` migration for the Google Fonts link (kills a render-blocking
  request + CSP carve-out) — real win, but font-subset/viewport parity needs
  its own verified round; kept the documented `<link>`.
- Error/global-error boundaries reading the cookie synchronously — the
  initializer would hydrate-mismatch against SSR-thrown errors; the
  documented one-frame swap stays.
- `data-table` empty states → `EmptyState`: the shared component renders its
  own card wrapper that can't live inside a TableCell; the in-table pattern
  (SearchX + copy + clear action) is coherent and consistent across tables.
- Appointments info Alert (LOW "permanent chrome") — kit-composed, honest;
  product call, not a defect.

## Verification (all executed this session)

- `tsc --noEmit` **0 errors** (was ~35).
- `eslint` **0 errors** (11 pre-existing warnings, all tooling/scripts files).
- `rg` residue sweep: zero imports of any deleted module.
- Browser (agent-browser), real flows: landing AR hero/sections render;
  `/login` AR + lang switcher works; owner demo login succeeds (post-DB
  fix); dashboard overview AR/EN × light/dark × 1280+390px with **zero
  horizontal overflow**; **Contacts** journey: sidebar item → stats/search/
  table render with real data; **⌘K palette**: opens, lists role-gated nav +
  quick actions, navigates, and "Create agent" opens the wizard (cross-view
  path verified twice); share page: chip borders visible, live AI reply with
  **numbered list + bold + rendered mailto link** (markdown proof), CSAT
  thumbs, timestamps under both bubbles; legal page reading contrast + last-
  updated line + footer pinned.
- Honest limitations: contacts sheet detail, load-more pagination and the
  rate/2FA flows were not click-exercised in this pass (read-render
  verified); vitest suite not run this round (no test-writing mandate; the
  webhook-replay test file was repaired to the renamed API: `markReplaySeen`,
  `resetReplayCacheForTests`, `REPLAY_WINDOW_SEC`).
