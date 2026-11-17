# Task 9-c — Hero chat demo: alive at first paint (honest content fix)

Agent: 9-c | Owner file: `src/components/marketing/hero-chat.tsx` (only file touched)

## Finding addressed
On first paint (and after every loop restart) `visible` was `0`, so the bubble
area rendered empty for THINK_MS (650) + TYPING_MS customer (1100) ≈ 1.75 s
before the opener mounted — the hero card read as broken/empty.

## Edits (surgical, 2 logic changes + comment sync)
1. State init (line 139): `React.useState(0)` → `React.useState(1)` —
   `SCRIPT[0]` (customer opener "How much is shipping to Riyadh?" /
   "كم سعر شحن الرياض؟") is on screen at first paint; progressive cadence
   starts from line 2 (ai typing → chatA1 with citation chip).
2. Loop reset (line 166): `setVisible(0)` → `setVisible(1)` inside the
   LOOP_FADE_MS clear — restarts on line 1, never blank mid-loop.
3. Stale comment on the loop state machine updated ("clear" → "restart on
   line 1 (never empty)").

## Untouched (verified intact)
- Reduced-motion path: `reduce` effect still sets `setVisible(SCRIPT.length)`
  (full static script, no timers).
- All a11y attributes (`role="img"` + aria-label landmark, aria-hidden typing
  bubble/composer/decor layers, tabIndex=-1 input).
- Animation law: no new ambient loops/motion; bubble entrance
  (`opacity/y/scale`, 0.32 s) and badge entrances unchanged.
- `Bubble` ~line 283 `initial`/`animate` props unchanged.

## SSR first-paint verification (static render-path reasoning; dev server
not started per constraints)
- Initial state `visible=1` → `shown = SCRIPT.slice(0, 1)` → the map renders
  one `<Bubble side="customer">` with `t("landing.chatQ1")` in the server
  HTML. Nothing effects-gates the opener (old code SSR'd empty because
  `shown` was `[]` and `typing` was null).
- Honest nuance: server-side `useReducedMotion()` returns `null` →
  `animate=true` → framer-motion SSR inlines `initial` (opacity:0) on the
  bubble; text is in the HTML (crawler-safe) and reveals at hydration via
  the existing 0.32 s entrance — eliminating the old ~1.75 s dead window.
- Note: task brief said SCRIPT[0] is the assistant's opener; it is actually
  the CUSTOMER's opener. Still the correct first-paint line (it is line 1 of
  the conversation; the AI's cited answer follows via typing indicator).

## Verification results (real outputs)
- `bunx tsc --noEmit` → exit 0, 0 errors.
- `bun run lint` → exit 0, 0 errors, 11 pre-existing warnings; grep for
  "hero-chat" in lint output = 0 findings.
- `git status --porcelain`: only `src/components/marketing/hero-chat.tsx`
  modified by this task (other modified files belong to tasks 9-a/9-b etc.).
