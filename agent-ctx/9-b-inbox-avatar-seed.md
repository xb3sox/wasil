# Task 9-b — Inbox avatar id-seeding (varied, stable hues per conversation)

## Objective
Every conversation avatar in the inbox read as an identical mark because all
demo conversations share the display name "زائر — مساعد المتجر" and the shared
`Avatar` hashed colors by `name`. The orchestrator already added an optional
`seed` prop to `Avatar` in `src/components/shared/ui-bits.tsx` (NOT touched by
this task — verified read-only that the prop exists, signature:
`seed?: string`, hashing `seed ?? name`). This task wires `seed={conversation id}`
through every per-conversation Avatar in the inbox panes.

## Files changed (exclusive ownership respected — 3 of 4 owned files touched)

### 1. `src/components/app/inbox/inbox-list-pane.tsx`
- **List row avatar** (line ~173, inside the conversation `<button>` row):
  `<Avatar name={contactTitle(c, t("inbox.guest"))} size={36} />` → added
  `seed={c.id}` + explanatory comment. This is the motivating fix: the
  conversation list now renders distinct, stable hues per row instead of a
  monotone wall of identical marks.
- **Preview line logic: untouched.** `{c.lastMessagePreview ? (<div .../>) : null}`
  remains gated on the DTO field exactly as before — verified no change.

### 2. `src/components/app/inbox/inbox-chat-pane.tsx`
- **Chat header avatar** (line ~150, the `conv ?` branch of the header):
  `<Avatar name={contactTitle(conv, t("inbox.guest"))} size={36} />` → added
  `seed={conv.id}` + comment. Same conversation keeps the same color as its
  list row.

### 3. `src/components/app/inbox/inbox-details-pane.tsx`
- **Lead-section avatar** (line ~268, inside the linked-lead card):
  `<Avatar name={contactTitle(conv, t("inbox.guest"))} size={32} />` → added
  `seed={conv.id}`. Its pre-existing comment ("same contactTitle seed as the
  conversation avatar → identical deterministic color") was updated to say
  "same contactTitle + id-seed … (list row + chat header)" so it stays truthful.

### 4. `src/components/app/inbox/inbox-view.tsx`
- **No change.** The view renders no Avatar at all (it is a pure orchestrator:
  state/queries/mutations only; no header avatar lives there). All three
  Avatar call sites in the inbox live in the panes above.

## Intentionally NOT seeded
No Avatar represents the logged-in user or an org-level identity in these
files — all three call sites render the conversation/contact identity
(`contactTitle(...)`), so all three got id seeds. The `ConversationDTO.id`
field is `string` (verified in `src/lib/types.ts`), so seeding compiles
without coercion.

## Verification (real outputs)
- `cd /home/z/my-project && bunx tsc --noEmit` → **exit 0, no output (0 errors)**.
- `bun run lint` → **0 errors, 11 warnings — exactly the stated baseline**;
  all 11 warnings are pre-existing (`no-console` in .agents/registry/scripts
  files, `no-page-custom-font` in src/app/layout.tsx, boundary console in
  view-error-boundary.tsx). **None of the 3 edited files appear in lint
  output; 0 new errors, 0 new warnings.**
- Dev server not started, no browser used, `ui-bits.tsx` untouched, no tests run.

## Effect
- Deterministic: hue derives from `c.id`/`conv.id` only — stable across
  reloads, rerenders, and locales (no dependence on the generic display name).
- Zero new dependencies; uses the curated `AVATAR_COLORS` palette already in
  the shared component.
- One conversation = one color everywhere (list row, chat header, details
  lead card), matching the Front/Airy reference-inbox pattern where every
  conversation carries a distinct visual identity.
