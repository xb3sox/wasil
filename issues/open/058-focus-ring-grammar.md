---
id: ISSUE-058
name: "Focus-ring grammar — one recipe everywhere (kit, app, auth, Tabs)"
labels: [design-system, a11y, epic-EP9]
depends_on: [ISSUE-056]
milestone: EP9
status: open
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
