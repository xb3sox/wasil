---
id: ISSUE-060
name: "Surface rhythm — card scale (padding/radius), help-surface unification, platform loading shape"
labels: [design-system, epic-EP9]
depends_on: [ISSUE-056]
milestone: EP9
status: closed
---

# ISSUE-060 — Card scale + help unification + loading shapes (audit DS-08, DS-22, DS-11)

## Scope
- **DS-08 (med)**: card paddings 4 variants + radius split (app `rounded-xl` vs marketing/pricing/inbox `rounded-2xl`). Declare: app cards = rounded-xl + SectionCard p-4; pricing/marketing = rounded-2xl p-6 (documented exception); login card p-5→p-6.
- **DS-22 (med)**: "Help Center" renders with divergent grammar on /help route (max-w-2xl, details/summary, text-2xl) vs in-app help-view (max-w-3xl, kit Accordion, text-xl→2xl). Minimum: unify FAQ row treatment; ideal: route page embeds the same FAQ data + Accordion styling.
- **DS-11 (med)**: platform-view:87 loads as a bare PageSpinner while siblings load shaped skeletons → StatCard grid + table skeleton (mirror analytics:206-227); agent-wizard:444-447 bare Spinner block; keep PageSpinner for dynamic()-chunk boundaries only.

## Acceptance
Card scale documented (in globals.css comment or DECISIONS.md), deviations gone or documented; both help surfaces use the same FAQ component; platform console loads with skeletons. DoD battery green.

## Resolution (closed)

### DS-08 — card scale declared + enforced (DECISIONS.md **D20**, SectionCard comment)
- App cards = `rounded-xl` + SectionCard `p-4`; pricing/marketing/widget-share/root-chrome keep `rounded-2xl p-6` as the documented exception; inbox three-pane frame `rounded-2xl → rounded-xl` (joined the app scale); login card `p-5 → p-6`.
- Kept intentionally (not cards): chat-bubble radii (bubble grammar), EmptyMedia/error-chip `size-12 rounded-2xl` (chip grammar), BrandMark `rounded-2xl` (brand shape).

### DS-22 — help surfaces unified on ONE data module + row treatment
- New **`src/components/app/help/help-faq.ts`** = single source of truth (categorized, ar+en).
- **Bug found & fixed during unification:** help-view's data still claimed file upload ("ارفع ملفًا (PDF/DOCX/TXT حتى 10 ميجابايت)" / "a file (PDF/DOCX/TXT up to 10 MB)") — stale after ARCH-01 removed the affordance. Shared module carries the corrected copy; both surfaces render it (route + in-app verified stale-free live).
- `/help` route now renders the same categorized data (was 8 diverging flat Q&As — gains the 2 dev-API FAQs + all corrected copy), aligned header scale (max-w-3xl, text-xl→sm:text-2xl), categorized sections with the same row treatment; stays JS-free details/summary (server page — a deliberate accessibility/no-JS property, documented in-source).
- help-view imports the module + local icon map.

### DS-11 — loading shapes
- platform-view: bare PageSpinner → shaped loading (7 StatCards with `loading` prop + table-shaped skeleton rows + audit skeleton + search-field skeleton); PageSpinner stays reserved for dynamic() chunk boundaries.
- agent-wizard creating block: labeled action-pending state → `role="status"` region (SR announcement).

### DoD evidence
- `bun run lint` → 0 errors / 5 pre-existing warnings · `bunx tsc --noEmit` → exit 0 · `bun run test` → 174 passed (18 files).
- Live browser: /help route (AR cookie + EN) — aligned h1, 6 categorized sections, stale file-upload copy absent; in-app Help — same shared sections, stale copy absent; platform admin console — 9 cards render post-restructure (screenshot /tmp/060-platform.png); Turbopack stale-module artifact cleared via dev restart, fresh-session check clean.
