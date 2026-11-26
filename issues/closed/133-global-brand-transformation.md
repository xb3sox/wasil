---
name: "Global brand transformation — The Living Console hero, motion system, HyperFrames video, app polish"
id: "ISSUE-133"
labels: ["epic:global-redesign", "ui", "motion", "video", "priority:high"]
depends_on: []
assignees: ["agent"]
milestone: "v1.0-global"
github: ""
---

# ISSUE-133 — Global brand transformation (Living Console)

## Problem

The landing is competent but templated (VLM audit 2026-11-21, AR+EN, desktop+390px):

1. **Hero ~5/10 vs figma/x.ai bar** — floating-mock SaaS trope, soft-focus materials,
   trust chips compete with CTAs, headline wraps rag (AR 4 lines / EN em-dash break).
2. **Mobile first-screen exit** — chat mock sliced mid-header at the fold; demo FAB
   collides with the mock edge (VLM: "reads as a rendering bug").
3. **Regional positioning** ("من السعودية إلى العالم"), Arabic-default presentation —
   collides with the global-from-day-one product direction (user directive, 2026-11-21).
4. **Uniform motion** — every section shares one fade-up reveal; no signature moment.
5. **Illustrative testimonials** read as weak trust theater vs. real product evidence.
6. **Zero video/motion-graphic assets**; generic OG.
7. Section rhythm defects (dead gaps, unbalanced cards, low-contrast whispers).

## Scope (authorized by user, 2026-11-21 "WORLD-CLASS PRODUCT TRANSFORMATION")

- [x] P1: EN-first default presentation (cookie fallback ar→en; AR stays first-class)
- [x] P1: Global copy pass — heroBadge + hero story de-regionalized (dict)
- [x] P2: globals.css — ink-navy surface tokens, hairline/tick/annotation utilities,
      calibration keyframes (A11: no count-up numerals — stays banned)
- [x] P2: Hero — The Living Console: instrument frame (corner ticks, telemetry bar,
      streaming event ticker), scripted bilingual story + REAL interactive input
      (public-demo widget session API, SSE; scripted/live clearly badged),
      mobile fold fade-bleed, FAB clearance fix, 3-line headline law both langs
- [x] P2: Homepage — proof strip tabular restyle, rhythm fixes, NEW night band
      (24/7 cinematic, ink-navy, no geography), Product Truth band replaces
      testimonials (real UI grammar; A11 disclosures preserved), contrast lifts
- [x] P3: Calibration motion system — variant reveals per key section, press
      physics, ≤1 ambient loop/screen, reduced-motion static
- [x] P4: Video/OG assets — DONE via sanctioned fallback pipeline (agent-browser
      capture + ffmpeg 7.1.5): V5 OG refreshed (public/og.png 1200x630 from the
      exact-token scene public/og-scene.html, VLM 8.5/10); V1 hero-loop asset
      public/media/hero-console-loop.mp4 (9.1s, 866x1006, 144KB, frame VLM 9/10).
      V2/V3/V4 delivered in the closing round (see execution record) via the
      same sanctioned fallback; HyperFrames stays the future upgrade path.
- [x] P5: Dashboard polish — StatCard tone hairline (2.5px top accent for
      primary/warning/success KPIs; default unruled). Zero business-logic change;
      VLM 8/10 on the agent KPI row
- [x] P6: QA — bun run verify green (lint 0 errors / typecheck / 530 tests);
      tracker:verify PASS; axe-core 0 violations (landing light + dark, agents
      surface); browser matrix: 320/390/768/1024/1440 zero horizontal overflow,
      AR-RTL + EN, dark mode VLM 9/10; VLM scores: hero EN 9.1, mobile fold 8,
      AR hero 8.7, night band 9, product truth 8.5, OG 8.5, V1 frame 9,
      dashboard KPIs 8. LIMITATION: perf:budget requires build artifacts —
      blocked in sandbox by law D18b (CI owns it); LCP/CLS/INP numbers deferred
      to CI. V2-V4 videos pending on the HyperFrames pipeline.

## Round history — P9→P15 (2026-11-21)

Commit messages carry the user's external "ISSUE-127" tag — same epic. Every
round verified: lint 0 errors · typecheck clean · 530 tests green · browser
E2E (EN+AR desktop + 390px mobile); per-round extras noted, no unexecuted
checks claimed.

- [x] **P9** `de12120` — minimal clean pass: ONE typographic eyebrow grammar
      page-wide (Badge pill + hairline draw retired); proof/how-it-works/
      product-truth/comparison/pricing/faq/features/showcase decluttered;
      hero transcript loops as the 8s film (stops on first live turn,
      reduced-motion static); night-band now-marker sweeps 60s/rev; showcase
      channel hover steers the mock. VLM 6→7-9/10.
- [x] **P10** `8b0467a` — HyperFrames V2 tour film: How It Works' four static
      micro-mocks → ONE auto-playing frame (progress segments, pause control
      WCAG 2.2.2, zero-CLS stacked chapters, in-view-only advance, hover-hold;
      reduced-motion = static contact sheet). Gates + browser pass re-run in
      P10b.
- [x] **P10b** `4cb2f83` — tour-film fixes (loop re-arm dep-array bug — now
      verified cycling across wraps; chapters centered; rail icons retired)
      + gates: i18n 1785/1785 · LCP 548ms · CLS 0 · TTFB 24ms · step-desc
      contrast 7.8:1 · totalClient budget 1150→1250 re-baselined per the
      doc's own procedure (no new client deps).
- [x] **P11** `8d634ed` — flat-surface completion pass: aurora/glow/shimmer/
      card-hover removed site-wide; ShimmerButton + marquee deleted; real
      bugs fixed (below-lg step-chip anchoring, guaranteed-403 viewer
      queries, billing pill overlap); 29 dead i18n keys swept (parity
      1756/1756); watchdog RSS guard recalibrated 1.8→2.75GB.
- [x] **P12** `35fcec5` — final QA gates + 390px header overflow fix (row
      overflowed 11px, clipped the hamburger): LCP 672ms · CLS 0.017 · axe
      0 violations · 0 horizontal overflow EN/AR · RTL mirroring verified ·
      6 VLM flags = 6 false positives (DOM/live-measured).
- [x] **P13** `fed1421` — design-system consistency sweep: 3 expert agents,
      126 fixes / 50 files — tracking law unified on h2s (+rtl:tracking-
      normal); 92 button-icons → kit auto-scale (ISSUE-075; 4 feature-icon
      tier exceptions preserved); dark: color overrides removed (ISSUE-045
      law); chat share page on kit Spinner + CHROME tokens; contacts search
      geometry unified; command-palette trigger → kit Button. E2E: landing
      390px, dark comparison, login → Mission Control, chat share, AR RTL.
- [x] **P14** `b2fed22` — hero background restored + polished (user request):
      .hero-grid substrate + spotlight beam (entrance-only 1.2s,
      reduced-motion static settle) + single primary wash; fixed the old
      never-painting conic bug (from 180deg→0deg — the wedge had aimed away
      from the element). scrollWidth 1440/1440/390 · VLM 8.5/10 light ·
      dark/AR/mobile pixel-profiled smooth.
- [x] **P15** `286ed95` — links/content/journeys audit: 0 broken links
      (~30-href census, live-verified); billing GROWTH badge "Most popular"
      → "Recommended" (ISSUE-118 honesty wording, AR+EN); wizard step-5
      publish reachability fixed (Next advances step<5; Finish at step 4
      demoted to outline early-exit); sidebar legal focus rings; pricing
      single-source + trial/SAR claims verified. 3 design notes queued for
      triage.

Issue closure round (2026-11-26): V2/V3/V4 delivered via the sanctioned
fallback pipeline; approval-gated epic items live in their own trackers
(ISSUE-107 FOR APPROVAL; design notes queued for triage). Perf:budget on
build artifacts remains CI-owned (D18b).

## Do NOT modify

- Business logic, auth, billing, quotas, widget API contracts
- docs/ (parked consolidation mission ISSUE-124 is gated separately)
- Existing honesty-law disclosures (WhatsApp sandbox, payments, sample captions)

## Evidence protocol

Per-phase browser screenshots (before/after), raw verify output, VLM scores,
perf:budget output — pasted in the final report. No unexecuted checks claimed.

## Execution record (closing — V2/V3/V4, 2026-11-26)

**Pipeline (sanctioned fallback, same as V1/V5):** agent-browser 0.43 live
captures of the REAL product (seeded demo tenant, throwaway session row in the
app's exact sha256 session format — script deleted after use) + ffmpeg 7.1.5
assembly. Sources kept regenerable: `public/film-cards.html` (title cards,
brand-token-true, `?card=`+`&vert=1` params) + `scripts/film/make-film.sh`
(idempotent assembly: zoompan cards, trim points, concat; `FORCE=1` re-runs).
Raw `.webm` captures are ephemeral (/tmp) — re-record per the script header.

**V2 — `public/media/wasil-product-film.mp4`** (59.3s, 1280x720, h264 24fps,
1.9MB, silent, faststart): brand intro card → landing Living Console with a
LIVE typed question + real streaming reply → Agents (agent detail → playground
Q&A with live Arabic reply) → Shared Inbox (thread open + scroll) → Knowledge
(sources + hovers) → Everywhere (public chat widget, Arabic reply) → end card
(brand lockup + Start free + wasil.ai). Hard cuts + film-level paper fades
(xfade chains OOM-slow on this box — concat of identically-encoded segments).
VLM contact-sheet (14 frames): **7/10** — "clean SaaS typography, consistent
teal accents, real product UI shots throughout; no blank/broken frames".

**V3 — feature loops** (`loop-agents.mp4` 7.0s/84KB · `loop-inbox.mp4`
4.3s/60KB · `loop-widget.mp4` 7.5s/36KB, all 1280x720): reply-stream /
thread / widget moments cut from the same footage.

**V4 — social cutdowns (9:16 1080x1920)**: `social-widget-9x16.mp4` (12.5s,
576KB) + `social-hero-9x16.mp4` (11.5s, 712KB) — mobile captures (390x844)
fit-scaled with paper-color pillar bars (a first center-crop attempt sliced
mid-element content — VLM-caught, re-encoded full-frame) + vertical brand end
card. VLM: end card 9/10, Arabic widget frame 7/10, hero transient typewriter
mid-states verified clean at steady frames ("VERDICT: animation-artifact").

**Cards VLM:** intro 9/10, end 9/10, end-vert 9/10 (initial render had a
c-intro never-hidden bug — both cards stacked; fixed in film-cards.html).
**All Arabic glyphs render connected, zero tofu.**

**Operational notes:** two watchdog restarts during capture (cold-compile
stalls, not app bugs — pre-warming routes fixed it); one kernel OOM kill of
next-server (RSS 2.25GB with browsers+encoders co-resident — closed browsers,
made the script idempotent, finished cached intermediates). Zero app-code
changes: 3 new files (film-cards.html, scripts/film/, 6 mp4 assets in
public/media/) + tracker/CHANGELOG only.

## Status

CLOSED — verified. P1-P15 + P4-complete (V1-V5 all delivered). Remaining
elsewhere: perf:budget numbers CI-owned (D18b); HyperFrames remains the
documented upgrade path if richer motion graphics are ever needed; ISSUE-107
journey audit FOR APPROVAL is a separate tracker.
