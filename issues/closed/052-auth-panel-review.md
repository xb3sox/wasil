---
name: "Auth panel review — demo grid truncation, copy, a11y, dialog close polish"
id: "ISSUE-052"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-051"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-052 — Auth component review + fixes

## Overview
User: "fix this auth component do review and fix all current issues and bugs in
it please" (screenshot: EN auth dialog with the quick-login cards truncating —
two cards both reading "Workspace…", every long email clipped).

## Root cause + full findings (code review + browser)
1. **P0 — grid density was viewport-driven inside a fixed-width container.**
   `grid-cols-2 sm:grid-cols-3`: `sm:` keys off the VIEWPORT (≥640px — always
   true on desktop) while the panel is capped at `max-w-md` (448px). Result:
   3 columns × ~140px cards → "Workspace owner" and "Workspace admin" both
   truncated to the same "Workspace…" and emails like
   `workspace-admin@wasil.ai` clipped mid-address. The screenshot IS this bug.
2. **Copy too long for the card**: `auth.demoPlatform` = "Platform admin —
   Wasil staff" (27ch) truncated even at 2 columns; AR carried the same
   suffix ("إدارة المنصة — فريق واصل").
3. **AR roleViewer was a gerund**: "مشاهدة" ("viewing") instead of the role
   noun — fixed to "مشاهد" (consistent across auth, team table, platform
   tenants — same shared key).
4. **Copy-chip timer leaked** past unmount (setState after unmount).
5. **Password-manager hooks**: email/password inputs lacked `name` attrs
   (autoComplete was present; `name` is what many managers key on).
6. **Floating dialog ✕ collided with content**: with tall dialogs scrolled
   (auth on mobile), the absolute close button floated bare over input icons.
7. Verified NON-issues (already correct, no change): `InputGroupButton`
   defaults `type="button"` (eye toggle cannot submit — verified by click),
   dialog internal scroll (`max-h-[85dvh] overflow-y-auto`), forgot/reset/2FA
   flows, error→field mapping (`authErrorField`), per-field `aria-invalid`
   + `aria-describedby`, demo landing views, RTL mirroring of the whole panel.

## Fixes (branch `fix/issue-052-auth-panel-review`)
- `auth-panel.tsx`: demo grid → `grid-cols-1 min-[420px]:grid-cols-2`
  (container-honest density; 1 column keeps full text on narrow phones);
  icon chip `size-8 → size-7` buys the pixels that fit
  `workspace-admin@wasil.ai` at 11px mono; `title` with the full string on
  BOTH persona lines (truncation becomes a last resort with a hover
  fallback); button-level duplicate `title` removed; `name="email"` /
  `name="password"` added; copy timer stored in a ref + cleared on unmount
  and before re-arm.
- `core.ts`: `demoPlatform` → "Platform admin" / "إدارة المنصة" (the staff
  suffix duplicated the logo's brand work and broke the card).
- `ops.ts`: AR `roleViewer` "مشاهدة" → "مشاهد".
- `dialog.tsx`: close button gains a frosted backdrop
  (`bg-background/70 backdrop-blur-sm p-1 rounded-md`) so scrolled content
  passes under it legibly in every dialog.

## Execution record — 2026-11-08

### DoD battery
- `bun run lint` → **0 errors** (5 pre-existing warnings).
- `bunx tsc --noEmit` → **exit 0**.
- `bun run test` → **139 passed | 2 todo (141)** — baseline unchanged.
- `GET /api/health` → `{"ok":true,"checks":{"db":"up"}}`.
- Console clean on a fresh load (a mid-session ChunkLoadError traced to the
  dev-server restart, not the code — cleared by reload).

### Evidence (agent-browser, AR + EN, desktop + mobile)
- EN dialog: all six personas + full emails visible
  (`/tmp/auth-en-fixed3.png`) — "Workspace owner / demo@wasil.ai",
  "Platform admin / platform@wasil.ai", "Workspace admin /
  workspace-admin@wasil.ai" (the longest), "Agent manager", "Support agent",
  "Viewer".
- AR dialog RTL: مالك المساحة · إدارة المنصة · مدير المساحة · مدير وكلاء ·
  موظف دعم · **مشاهد** + full emails (`/tmp/auth-ar-fixed2.png`).
- Mobile 375px: grid collapses to one column, zero truncation
  (`/tmp/auth-ar-mobile.png`).
- A11y tree exposes the complete role + email per button (snapshot).
- Functional: eye toggle flips type without submitting (dialog stays open);
  "نسيت كلمة المرور؟" switches to reset mode (heading "إعادة تعيين كلمة
  المرور", password hidden, back link present); demo "مالك المساحة" signs in
  and lands on `?view=overview` with sidebar + greeting.
