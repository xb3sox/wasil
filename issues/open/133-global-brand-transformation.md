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
- [~] P4: Video/OG assets — DONE via sanctioned fallback pipeline (agent-browser
      capture + ffmpeg 7.1.5): V5 OG refreshed (public/og.png 1200x630 from the
      exact-token scene public/og-scene.html, VLM 8.5/10); V1 hero-loop asset
      public/media/hero-console-loop.mp4 (9.1s, 866x1006, 144KB, frame VLM 9/10).
      HyperFrames remains the pipeline for V2 (45-60s film), V3 (feature loops),
      V4 (social cutdowns) — pending, documented.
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

## Do NOT modify

- Business logic, auth, billing, quotas, widget API contracts
- docs/ (parked consolidation mission ISSUE-124 is gated separately)
- Existing honesty-law disclosures (WhatsApp sandbox, payments, sample captions)

## Evidence protocol

Per-phase browser screenshots (before/after), raw verify output, VLM scores,
perf:budget output — pasted in the final report. No unexecuted checks claimed.
