---
id: ISSUE-058
name: "Focus-ring grammar — one recipe everywhere (kit, app, auth, Tabs)"
labels: [design-system, a11y, epic-EP9]
depends_on: [ISSUE-056]
milestone: EP9
status: closed
---

# ISSUE-058 — Single focus-visible ring recipe (from audit DS-05)

## Scope (audit finding DS-05, high)
Three live grammars + one legacy:
- Kit: `ring-[3px] ring-ring/50` (button, select, toggle, switch, accordion, site-header:78,91,154)
- App: `ring-2 ring-ring/50` (app-shell:337,401,496,615, inbox, leads, help)
- Full-opacity: `ring-2 ring-ring` (auth-panel:402,432,496,506,538,568, agents-view:252, login-view:48,53)
- Legacy: `ring-2 ring-ring ring-offset-2` (kit tabs:32, badge:7)

## Fix
Standardize `outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50` everywhere; port kit Tabs trigger to the current-registry trigger style.

## Acceptance
`rg "ring-ring\b"` → 0 hits outside the single documented recipe; `rg "ring-offset"` → 0. Auth/login focus rings visually match the app. DoD battery green.

## Resolution (closed)

Canonical recipe now `outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50` everywhere.

| Grammar | Sites migrated |
|---|---|
| App `ring-2 ring-ring/50` → `[3px]` | inbox-view ×5, leads-view ×3 (+ `ring-offset-card` removed on lead-name button), app-shell ×4 (org switcher, nav, mobile sidebar, avatar trigger), marketing footer ×4, /help summary, agents-view filter chip, help-view quick-card, overview recent-row |
| Full-opacity `ring-2 ring-ring` → canonical | auth-panel ×6 (forgot link, pw toggle, back-to-signin, mode switch, demo card, demo-pw chip), login-view ×2 (back link, brand link), agents-view AgentCard |
| Kit legacy `ring-offset-*` → canonical | tabs.tsx Trigger + Content (ring-offset-background removed), badge.tsx (`focus:` → `focus-visible:`), dialog.tsx Close, sheet.tsx Close, resizable.tsx handle |
| Selection (non-focus) ring | agent-detail widget-color swatch `ring-2 ring-primary ring-offset-2 ring-offset-background` → `ring-2 ring-primary` (offset grammar retired) |

Tabs trigger ported to the canonical **ring recipe** while preserving the existing visual treatment (minimal diff; a full registry visual port stays out of scope per no-unnecessary-rewrites).

### Acceptance evidence
- `rg 'ring-ring[" ]'` → 0 hits (no full-opacity `ring-ring` anywhere).
- `rg 'ring-offset'` → 0 hits.
- Remaining `ring-2` sites are non-focus by design: pricing popular accent (`ring-primary`), avatar status/stack rings (`ring-background`), sidebar.tsx orphan kit (`ring-sidebar-ring` — disposition owned by ISSUE-061 orphan ADR), chat-client fixed-light surface (owned by ISSUE-061 DS-13 chrome tokens).
- Live browser (agent-browser): login AR/RTL Tab-focus on password toggle → computed `box-shadow … 0px 0px 0px 3px` at `oklab(…/0.35)` (= ring/50), classes `focus-visible:ring-[3px] ring-ring/50`; dashboard sidebar nav Tab-focus → identical 3px/50 shadow. Auth and app rings now match. 0 page errors.

### DoD
- `bun run lint` → 0 errors / 5 pre-existing warnings · `bunx tsc --noEmit` → exit 0 · `bun run test` → 174 passed (18 files).
