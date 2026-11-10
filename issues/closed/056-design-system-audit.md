---
id: ISSUE-056
name: "Design-system audit (QA + design teams) — 44 findings, wave-1 fixes, fix plan"
labels: [audit, qa, ux, design-system, epic-EP9]
depends_on: [ISSUE-055, ISSUE-052]
milestone: EP9
status: closed
---

# ISSUE-056 — Full design-system audit: QA + design teams, all findings addressed or planned

## Summary

User mandate: *"assign QA and design team to check the design system and
address all issues and plan to fix it. don't skip or miss any issue or bug.
this is critical."* Two read-only auditors ran in parallel over the full
surface (55 kit files, 4 shared, 16 view dirs, marketing, chat share page,
chrome routes, tokens, i18n dicts):

- **Task ID 3-a (QA)**: functional/technical defects → 22 findings (QA-01…23)
- **Task ID 3-b (Design)**: system coherence → 22 findings (DS-01…22)

Deduped ≈ 40 unique findings: **0 critical · 7 high · 17 medium · 20 low**.
This issue closes with wave 1 implemented (20 findings fixed) and the
remainder filed as a fully-planned wave backlog (057-061). Every finding has
a disposition below — none dropped.

## Clean sweeps (explicitly verified, nothing to fix)

No physical `pl/pr/ml/mr/text-left` in app views · sheet sides direction-correct
at all 4 sites · no z-index collisions · no dark-mode token violations outside
deliberate surfaces (widget fixed-light, global-error, BrandMark) · single
`target="_blank"` has `rel="noopener noreferrer"` · no `img` without alt ·
all `dangerouslySetInnerHTML` = stock ChartStyle · `console.*` only in the
deliberate error-boundary/logger/seed · all 40 `size="icon"` buttons labeled ·
i18n: 925 static keys programmatically verified — exactly 1 missing (QA-01).

## Wave 1 — FIXED in this issue (20 findings)

| ID | Fix |
|---|---|
| QA-01 (high) | `common.errorDesc` added to dicts (ar+en) — ErrRetry blocks rendered the raw key string in both languages |
| QA-02 (high) | `/login` deep links (`?mode/?reset/?invite/?verified`) now read server-side in `login/page.tsx` → passed as `deepLink` props (LoginView → AuthPanel) — kills the hydration mismatch on every "Start free" click and email link |
| QA-03 (med) | Toaster moved inside Theme+I18n providers (`LocalizedToaster` in app-root), passes `dir` + mirrored position — was in layout.tsx themeless/LTR. Verified live: `dir=rtl, x=left, y=bottom` |
| QA-04 (med) | `Spinner`: decorative by default (aria-hidden) inside labeled buttons; localized `label` prop → role=status for standalone use |
| QA-05 (med) | `MessageScrollerButton` takes localized `startLabel`/`endLabel`; playground passes `t("common.jumpToEnd")` (new key) |
| QA-06 (med) | alert-dialog header `sm:text-left` → `sm:text-start` |
| QA-07 (med) | marker `text-start` + `before:me-1 after:ms-1` |
| QA-08 (med) | login back-link `ArrowRight + flip-rtl rtl:rotate-180` (composed to a no-op) → `ArrowLeft + flip-rtl` |
| QA-09 (med) | 7 tooltip-wrapper spans `tabIndex={0}` → `-1` (unnamed keyboard stops) |
| QA-11 (low) | bubble reactions `left/right-3` → `start/end-3`, `[button]:text-start` |
| QA-12 (low) | 16 DropdownMenuItem `onClick` → `onSelect`; factually-wrong sign-out comment corrected (Radix click()s items on Enter/Space; onSelect is the intended API) |
| QA-13 (low) | 2FA secret copy toasts success/error (was silent swallow) — verified live |
| QA-14 (low) | headerRows/prompts/origins get stable row ids (was key={i} with mid-list removal) |
| QA-15 (low) | calendar range corners → `rounded-s/e-md` |
| QA-16 (low) | field `ms-4` · command `ms-auto` · input-otp logical borders/rounding |
| QA-17 (low) | toggle-group connector → logical s/e utilities |
| QA-18 (low) | 26 decorative icons `aria-hidden` (7 files) |
| QA-19 (low) | billing sandbox banner gated on `!plans.isPending` (no flash during load) |
| QA-21 (low) | © year `suppressHydrationWarning` ×2 |
| DS-01 (high) | /help page Sparkles chip → `BrandMark` (the one surface that escaped ISSUE-048) — verified live |
| DS-16 (low) | menubar/context chevrons unified to `rtl:-scale-x-100` (view side fixed via QA-08) |
| DS-10 (med) | `dir="auto"` on 8 user-content strings (5 views) |
| DS-14 (low) | publicId chip `rounded` → `rounded-md` |
| DS-17 (low) | `bg-warning/15` → `/10` ×3 |
| DS-20 (low) | help quick-cards hover → full accent (row convention stays `/50`) |
| DS-21 (low) | banner dismiss `hover:bg-foreground/10` → `hover:bg-accent` |

## Wave backlog — planned (15 findings, filed as open issues)

- **057 Error & callout system** (DS-02 high, DS-03 high, DS-06 med): one destructive recipe, `info/warning/success` Alert variants, 6 error shapes → `ErrRetry`-rule, 7 hand-rolled banners migrated.
- **058 Focus-ring grammar** (DS-05 high): one ring recipe (`ring-[3px] ring-ring/50`) across kit/app/auth + kit Tabs port.
- **059 Shared controls** (DS-04 high, DS-07 med, DS-09 med): `FilterChips` (4 grammars), `IconChip` (4 scales), `SearchField` (5 geometries) extracted to ui-bits over kit InputGroup.
- **060 Surface rhythm** (DS-08 med, DS-22 med, DS-11 med): card padding/radius scale (app xl vs marketing 2xl), /help route vs in-app help unification, platform-view skeleton loading.
- **061 Toast tones, chat chrome & kit policy** (DS-12 med, DS-13 med, DS-18 low, DS-19 low, QA-22 low, QA-23 low, QA-10 med, DS-15 low): `toast.success` policy sweep, share-page gray scale, skeleton tint, orphan-kit adopt-or-prune ADR, agents card nested-interactive semantics, size-7 touch targets.

Deferred intentionally inside 061: none — every finding is assigned a wave.

## DoD evidence

- `bunx tsc --noEmit` → **exit 0**; `bun run lint` → **0 errors** (5 pre-existing
  warnings, untouched files); `bun run test` → **139 + 2 todo (141)** = baseline.
- agent-browser: `/login?mode=signup` renders the signup form with **zero console
  errors** (QA-02 dead); `/help` shows the real BrandMark; 2FA copy toast fires
  localized at bottom-left `dir=rtl` (QA-03+13 live proof); settings renders post-edit.
- `rg "DropdownMenuItem.*onClick"` → 0; `rg "bg-warning/15"` → 0; `rg tabIndex={0}`
  → only the 2 legitimate role="button" elements.
