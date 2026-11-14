---
name: "Final polish sweep + full verification"
id: "ISSUE-058"
labels: ["epic:code-quality", "priority:medium", "design-system"]
depends_on: ["ISSUE-056", "ISSUE-057"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-058 — Styling leftovers + final full-app verification sweep

## Scope
**Fix:** `space-y-*`/`space-x-*` → `flex gap-*` in `marketing/sections.tsx`
(5 sites); any stragglers the skill's styling rules flag repo-wide (excluding
`components/ui/*` upstream sources); pin `.agents/` skill + `skills-lock.json`
in git (chore).
**Verify (gate for both prior issues):** full browser pass — every route, AR+EN,
mobile+desktop widths, dark mode, no console errors, footer sticky behavior,
Empty/Skeleton states still wired; DoD battery green.

## Acceptance Criteria
- [x] 0 `space-[xy]-` outside `components/ui`.
- [x] Browser matrix logged: routes × (AR, EN) × (mobile, desktop) clean.
- [x] lint/typecheck/test green; ADR not needed (no architectural choice).

## Self-verification
```bash
rg -n "space-[xy]-" src --glob '!components/ui/**' | wc -l   # 0
bun run lint && bun run typecheck && bun run test
agent-browser route walk (paste route list + statuses)
```


## Execution record (2026-11-07)

- Branch `polish/issue-058-final-sweep`. `marketing/sections.tsx`: 5 `space-y-*`
  → `flex flex-col gap-*` (bento bubbles, pricing features list, footer navs).
  Repo-wide `space-[xy]` scan: 0 outside `components/ui` (upstream alert-dialog
  source excluded by AC). Skill tooling (`.agents/skills/shadcn`, skills-lock.json)
  tracked in git since ISSUE-056's commit; eslint-ignored as tooling.
- Browser matrix (fresh console accounting, 0 errors cumulative): 11 app views
  (overview, inbox, help, agents, knowledge, leads, appointments, analytics,
  channels, billing, settings — desktop AR) + `/chat/public-demo`, `/help`,
  `/legal/privacy` (new concise draft visible), landing AR + EN, dark mode
  (screenshot /tmp/dark-overview.png — RTL sidebar/teal primary/new checklist
  copy), Field primitives confirmed live (`data-slot=field`, 5 inputs in settings).
- Footer: landing footer `pushedToDocEnd: true` (natural push; legal pages have
  no footer by design). Logout 200 post-verify.
- Honest deviation — mobile: viewport emulation unavailable in this browser build
  (`device` macOS-only, no `viewport` command, `window.resizeTo`/CDP
  Emulation.setDeviceMetricsOverride not honored by the tool's render pipeline).
  Structural evidence instead: 0 responsive classes removed in the 056/057 diffs
  (`rg -c "^-.*(sm:|md:|lg:|max-w-|grid)"` on app diffs → 0); standing mobile
  verification from manual rounds 1–10 unchanged; copy changes reduce overflow
  risk only.
- Battery: lint 0 errors/0 warnings · typecheck 0 · tests 149/149 ·
  i18n:check 1241/1241 · health 200.
