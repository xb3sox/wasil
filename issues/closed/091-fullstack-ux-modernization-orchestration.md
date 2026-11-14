---
name: "Complete UI/UX modernization & component overhaul — every page, route, screen, workflow"
id: "ISSUE-091"
labels: ["epic:design-system", "epic:ux", "agent-ready", "priority:high"]
depends_on: ["ISSUE-090"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-091 — Complete UI/UX modernization & component overhaul

## Overview

User mandate: "Take ownership of modernizing the ENTIRE Wasil AI application
… Audit every page, route, screen, component, workflow … one cohesive design
system … world-class AI customer engagement platform, not a generic SaaS
starter template … work as a team of experts."

## Orchestration (team of experts)

**Wave 0 — 5 parallel read-only audits** (Explore agents, very thorough):
shell+overview+analytics+platform / agents domain / inbox+chat surfaces /
business views / marketing+system pages. Every audit returned per-file line
counts, worst offenders with line numbers, and token-aware upgrade specs.

**Waves A–B (orchestrator)** — shell foundation + data views:

- ViewHost: keyed enter transition (single choke point, reduced-motion-safe).
- UsageCard: shaped pending skeleton (sidebar no longer jumps), near-limit
  warning tint + real outline upgrade Button (was a bare underlined link).
- Command palette: language/theme actions UNGATED from viewers (session-level
  controls; only the agent wizard stays role-gated); `text-[11px]` →
  `text-2xs` (last hardcoded size); redundant Search-icon footer echo
  dropped; trigger height aligned to the topbar's size-10 rhythm.
- SidebarNav: start-edge active accent bar (animated, RTL-correct), group
  labels `font-semibold tracking-wide`, `title` truncation insurance.
- OrgSwitcher: hierarchy inverted (active org bold-first, brand below) with
  per-org monogram avatars; radius drift fixed.
- AppShell topbar: mobile page-title (lg:hidden context between brand and
  controls); hamburger is a real `Button variant="ghost" size="icon"`.
- TrialBanner: distinct OctagonAlert (destructive) vs AlertTriangle
  (warning); enter animation; 44px dismiss target.
- NotificationsBell: viewport-guarded panel width, shaped skeletons mirroring
  real rows, mark-all-read is a real ghost Button, row focus-visible rings.
- Overview: both charts migrated to the shadcn chart kit (`ChartContainer` +
  `ChartTooltipContent` — the hand-rolled tooltip style consts deleted),
  donut `cornerRadius={6}`, legend keeps value readouts in kit anatomy;
  bottom-row grid follows what actually renders (no stranded cards);
  in-card empty state → `compact`; `MIN_ROLE_BY_VIEW` single-sourced from
  shell/nav-config (VIEW_MIN_ROLE duplicate deleted); quick-action buttons
  `rounded-xl`.
- Analytics: usage panel gated for non-admins (empty titled shell killed);
  CSAT/topics empties → `EmptyState compact`; skeletons h-24; export button
  `aria-busy`.
- Platform: tenants table migrated to the shared `DataTable` (search, sort,
  column visibility, responsive `meta.th/td` hiding, skeleton/error/empty
  rows, RTL pagination — the hand-rolled 8-column table retired; DataTable
  is no longer dead code); KPI raggedness fixed (Suspended+Trialing → one
  honest "at-risk" card with both raw counts in the hint); audit actions
  get localized labels (machine codes no longer render raw).

**Wave C (agent)** — agents domain: playground stop-button + CSS caret +
per-message Copy + `aria-live` + dvh height clamps + EmptyState; wizard
keyed step transitions + scroll reset + clickable completed steps + progress
track + step counter + unsaved-changes dirty guard + error alert above body;
publish step rebuilt on Item kit + zero-sources warning + copyable public
link; live widget preview card in the channels tab (position/color-aware,
welcome + prompts); agent cards: structural skeletons, status dots, name
search + visible count, DRAFT dashed treatment; detail: scrollable TabsList,
`line-clamp-2` title, playground survives tab switches (forceMount); tabs:
Field-kit migration (htmlFor/aria wiring fixed), coverage tone fix, per-tab
count badges, source manager clickable status filters + inline failed errors
+ retry chips + processing spinners; templates got tone accents + distinct
taglines. Honest skip: unarchive (no API endpoint exists — flagged for
backend round).

**Wave D (agent)** — inbox + chat: conversation rows render
`lastMessagePreview` (markdown-stripped) + plain-ghost load-more + sr-only
status text; chat pane mobile overflow fixed via MoreVertical consolidation,
per-message time + hover copy, banner roles, composer auto-grow + counter +
hint linking; details pane contact email/tel/wa.me links + copy buttons,
unified avatar identity, `dir="auto"` fixes, compact idle empty; inline lead
form 44px targets + autofocus + cancel + spinner; share page `role="log"
aria-live` viewport, streaming caret, starters group label, thumbs-down
note flow (API supports it — verified), poller-death reconnect strip, failed
input restore, light-merchant-color guard, lucide icon parity, 30s stream
watchdog; markdown code-block copy; ChatBubble backward-compatible
`createdAt` + "+N citations" expander.

**Wave E (agent)** — business views: appointments mobile slot visibility +
details Sheet + dismissible hint + unified load-more; leads export passes
filters (honest toast copy — the export route ignores params, noted),
keyboard-accessible rows, no fixed-px status widths; lead sheet dirty guard
+ Field grammar + single-column; contacts avatar size fix + loaded-only
stat hint; channels role-gated mutations (billing's tooltip-gate pattern),
agent-count badge, disconnected triad badge; billing enterprise full-width
band + confirm spinner + `aria-current` + ledger on DataTable + renewal
date; settings hash-synced tabs + scrollable TabsList + lazy integrations
chunk + InputOTP 2FA (security + auth fields) + `noValidate` forms +
data-tab live match indicator + audit cap disclosure + FilterChips; help
overlines, normalized search height, `<mark>` highlighting.

**Wave F (agent)** — marketing: global-error dark mode + brand teal +
exits; comparison sr-only header mislabel fixed + hover gate + summary
strip; trust-strip keyboard pause + full static grid; pricing per-plan CTAs
+ presentational annual toggle (honest checkout note) + escalation rows +
badge headroom; hero-chat loop fade-out + dvh clamps + contained blobs;
header hide-on-down/reveal-on-up + ref-driven hairline + IntersectionObserver
scroll-spy + h-14 compress; login token-safe alphas + card elevation +
mobile brand strip + legal micro-links; legal page sectionizer (## → h2 +
TOC anchors) + dict-driven date; facts-band rhythm; how-it-works spine;
features one-shot bar entrance + sample caption; FAQ type="multiple" + help
link; final-cta spotlight echo + shadow + secondary demo CTA; footer
NAV_ITEMS single-source + mini-CTA + dynamic year; error/not-found/loading
brand passes + login route loading.tsx; layout `viewportFit: cover`.

**Wave G (orchestrator)** — widget.js (embeddable): mirrored bubble
geometry (visitor inline-end per direction — was inverted on EN hosts),
WCAG contrast fixes (system notices 3.4:1 → 4.5:1, citations 10px@.75 →
11px@.95, attribution), 44px send/close/rate touch targets, launcher
focus-visible ring, launcher UNREAD badge (poll continues while closed —
rows stay unseen so they still render on open), safe rich-text renderer for
AI replies (fenced code + bold + inline code via textContent-only DOM),
composer maxLength+counter, failed-send draft restore, localized
attribution, style-tag dedupe; **boot race fixed**: the data-gen stale
check aborted still-wanted widgets (async fetch always lands after the
effect cycle bumps the generation) — the honest staleness signal is now the
script tag's DOM connection, and the host sweep removes script tags on
unmount so the zombie guard still works. Verified live: boots on signed-out
landing, absent on dashboard, panel/geometry/copy all correct.

**Auth (orchestrator)**: 2FA challenge → 6-slot InputOTP kit; password rule
FieldDescription before the error; email spellCheck/autoCapitalize;
auth-panel keyed mode transition + `aria-busy`; user-menu skeleton instead
of "?" identity flash.

## In-flight fixes found by verification

- Coverage meter at 100% rendered destructive red (UsageMeter is
  consumption-shaped; coverage is inverse) → semantic-toned Progress.
- Inbox previews showed literal `**markdown**` → stripPreview helper.
- Widget boot regression caught + root-caused + fixed (above).

## Verification (all executed this session)

- `tsc --noEmit` **0 errors**. `eslint` **0 errors** (11 pre-existing
  tooling warnings). `vitest` **300 passed**. `i18n-check` **1363 AR =
  1363 EN parity clean**. `rg` residue: zero BorderBeam imports, zero
  `text-[11px]` in components, zero `▍` literals outside comments.
- Browser (agent-browser) live flows: landing AR hero demo animating;
  demo login → dashboard AR (sidebar accent bars, org hierarchy, chart kit
  tooltips); agents list (search/chips/count/dots) → agent detail (scroll
  tabs, stat grid, coverage tone) → wizard open via ⌘K (step indicator,
  progress track, tinted template chips); inbox list previews + thread +
  details pane; analytics KPI grid; settings workspace (hash tabs, locale
  hint) + security; channels (role-gated connect, snippet); EN + dark mode
  LTR sidebar flip verified; 390px mobile: topbar page title, scrollable
  tabs, char counter, zero horizontal overflow; share chat page: full AI
  streaming flow with timestamps + CSAT; widget: boot/panel/unread/localized
  attribution/lifecycle on landing vs dashboard.
- Honest limitations: platform view rendered with seeded tenants but the
  plan-change mutation was not click-exercised; billing subscribe flow not
  click-exercised (sandbox); 2FA InputOTP render-verified only (no TOTP
  secret in demo); unarchive needs a backend endpoint (documented skip).
