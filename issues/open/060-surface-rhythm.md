---
id: ISSUE-060
name: "Surface rhythm — card scale (padding/radius), help-surface unification, platform loading shape"
labels: [design-system, epic-EP9]
depends_on: [ISSUE-056]
milestone: EP9
status: open
---

# ISSUE-060 — Card scale + help unification + loading shapes (audit DS-08, DS-22, DS-11)

## Scope
- **DS-08 (med)**: card paddings 4 variants + radius split (app `rounded-xl` vs marketing/pricing/inbox `rounded-2xl`). Declare: app cards = rounded-xl + SectionCard p-4; pricing/marketing = rounded-2xl p-6 (documented exception); login card p-5→p-6.
- **DS-22 (med)**: "Help Center" renders with divergent grammar on /help route (max-w-2xl, details/summary, text-2xl) vs in-app help-view (max-w-3xl, kit Accordion, text-xl→2xl). Minimum: unify FAQ row treatment; ideal: route page embeds the same FAQ data + Accordion styling.
- **DS-11 (med)**: platform-view:87 loads as a bare PageSpinner while siblings load shaped skeletons → StatCard grid + table skeleton (mirror analytics:206-227); agent-wizard:444-447 bare Spinner block; keep PageSpinner for dynamic()-chunk boundaries only.

## Acceptance
Card scale documented (in globals.css comment or DECISIONS.md), deviations gone or documented; both help surfaces use the same FAQ component; platform console loads with skeletons. DoD battery green.
