---
name: "Agent wizard adopts the Field grammar (D24 form standard) — 13 label-control stacks"
id: "ISSUE-076"
labels: ["epic:product-quality", "agent-ready", "priority:high"]
depends_on: ["ISSUE-072"]
milestone: "v1.0-readiness"
---

# ISSUE-076 — Agent wizard Field grammar migration (D24 batch 2)

## Overview
D24 made the Field kit (`FieldGroup`/`Field`/`FieldLabel`/`FieldDescription`/`FieldError`)
the form standard and left existing forms on an opportunistic migration path.
The pilot (leads add-lead dialog), auth panel (ISSUE-073) and settings security
tab (ISSUE-074) are done. Next highest-visibility form per the UI mission's
phase order: the 6-step **agent creation wizard** — the primary onboarding
surface (16 `Label` occurrences; 13 are label-control stacks, 3 are radio-card
labels that must stay `Label`).

## Current State & Identified Gap
`src/components/app/agents/agent-wizard.tsx` builds every field as a hand-rolled
`div.flex-col.gap-1.5` + `Label` + control + optional hint `<p>`. Zero
`data-slot=field` hooks for tests/E2E; hints are raw `<p>`; the language and
response-length RadioGroups have no programmatic group label (visual-only).

## Target Files & Path Scope
**Modified:**
- `src/components/app/agents/agent-wizard.tsx`
  - Step 0: business name, website (+hint → `FieldDescription`), description.
  - Step 3: agent name, tone (Select — add `id`/`htmlFor` association),
    greeting (+hint → `FieldDescription`), language RadioGroup (+`aria-label`),
    response-length RadioGroup (+`aria-label`).
  - KnowledgeStep: text title/content, URL, FAQ question/answer — 5 stacks.
**Untouched (deliberate):**
- Radio-card `Label` wrappers (steps 1/3) — kit pattern for clickable radio
  cards; converting to FieldLabel would fight the `has-[>[data-slot=field]]`
  card classes.
- Step-level `stepError` Alert + KnowledgeStep form-level `err` paragraph —
  these are form-level surfaces (no per-field error state exists in the
  wizard's step-validate model); `aria-describedby` wiring preserved verbatim.
  Converting them to per-field `FieldError` would change where/what renders.
- Purpose RadioGroup cards, templates chips, step indicator, footer logic.
**No changes:** i18n dicts, dialog chrome, `ui/field.tsx` (kit stays stock).

## Implementation Constraints
- Behavior-preserving: same ids, same `aria-describedby`, same submit flow.
- `Field` default vertical gap-3 replaces the `gap-1.5` stacks (canonical kit
  spacing, matches the shipped pilot/auth look); hints keep `text-xs` via
  className to preserve pixel parity (kit default is text-sm).
- RTL/law compliance: no physical direction classes introduced.
- Per-field `data-invalid` is NOT fabricated — the wizard has no per-field
  error model; `aria-invalid` stays untouched.

## Agent Self-Verification Commands
```bash
bun run typecheck && bun run lint && bun run test
# Coordinated rebuild (watchdog v5 swaps :3000), then browser E2E:
bun run build
#   - wizard: [data-slot=field] count ≥ 13, FieldLabel htmlFor wiring,
#     EN + AR-RTL, dark, 390px; step validation still blocks Next.
```

## Acceptance Criteria
- [x] All 13 label-control stacks render through Field/FieldLabel; hints via
      FieldDescription; zero hand-rolled `flex flex-col gap-1.5` field stacks left
      (browser: step 0 = 3 fields, persona = 5 fields, knowledge tabs wired).
- [x] Language/response-length RadioGroups carry `aria-label` (browser snapshot:
      `radiogroup "اللغة الافتراضية"` / `radiogroup "طول الرد"` named; EN wizard
      step 0 = 3 fields; tone combobox named via FieldLabel htmlFor=id pairing).
- [x] typecheck 0 · lint 0 errors (5 pre-existing warnings) · vitest **275/275** (29 files).
- [x] Browser E2E on the rebuilt artifact (coordinated `bun run build` → watchdog
      swap ~7s, health 200 post-swap): AR-RTL full wizard walk — step validation
      ("وصف النشاط مطلوب" role=alert), template chip, text/URL/FAQ knowledge tabs
      (labels verified), persona Select/RadioGroups, preview playground, Finish →
      `?view=agent-detail` — EN/LTR + dark + 390px mobile (no h-overflow); zero
      console/page errors.
- [x] CHANGELOG entry + conventional commit.
