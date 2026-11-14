---
name: "Inspiration-driven polish wave — trend charts, KPI anatomy, topic chips, hero first paint, inbox identity"
id: "ISSUE-093"
labels: ["epic:design-system", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-092"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-093 — Inspiration-driven polish wave (design taste + bug fixes)

## Overview

User directive: gather design inspiration from the web (real product references +
generated concept boards) to calibrate UI taste, then "continue working on the goal
and fix all the bugs. work as team". Method: browser-audited the live app first
(AR/EN × light/dark × desktop/390px), distilled concrete patterns from reference
inboxes/dashboards (Front/Airy three-pane inboxes, premium AI-dash KPI anatomy),
then ran a strict-ownership fix wave (orchestrator + 3 parallel subagents).

## Inspiration material (saved under `audit/inspiration/`)

- Image-search references (OSS-hosted): premium AI-SaaS dashboards, helpdesk
  inboxes (Front, Airy), landing heroes — studied at pixel level, not just mood.
- Generated concept boards (z-ai image): Wasil-teal dashboard + landing concepts —
  used for palette/mood confirmation only (warm neutral + deep teal holds).

## Browser-verified findings → fixes

1. **Trend charts rendered a single dot** (overview + analytics flow/growth
   charts). Root cause: `/api/analytics/overview` built `series` from DB buckets —
   "a day appears iff ANY series has a row" — so a fresh org (all activity today)
   returned a 1-point series and `Area type="monotone"` cannot draw a line through
   one point. **Fix (orchestrator)**: zero-fill every Riyadh day from `start` to
   `end` (+03:00 has no DST; 24h steps from Riyadh midnight; 366-day cap already
   enforced upstream). Honest data — zero days ARE zero — and the chart now shows
   a real trend (verified: 7 points, line + gradient fill render).
2. **KPI cards tall with dead horizontal space app-wide** (overview, analytics,
   knowledge). Root cause: `StatCard` header used `flex-row justify-between`, but
   the kit's `CardHeader` is a CSS grid — `display:grid` wins, `flex-row` is dead,
   so label + icon stacked vertically. **Fix (orchestrator)**: icon rides the kit's
   `CardAction` slot (`grid-cols-[1fr_auto]`) — one label+icon row, value below.
   Benefits every StatCard consumer (one system, one anatomy).
3. **Trending-topic chips glued counts + bidi reorder** ("تبدي×1", RTL reorders
   `sell×1` visually). **Fix (Task 9-a)**: chip = inline-flex gap-1.5, token in a
   `dir="auto"` truncate span, count in a `dir="ltr" tabular-nums text-muted-foreground`
   span — reads `سمر ×1` / `sell ×1` correctly in both directions. Display-only.
4. **Analytics KPIs lacked honest context** — added hints verified true against
   route.ts: conversations "created in range", messages "visitor + AI messages"
   (staff replies excluded). No invented claims; labels that self-explain got none.
5. **Inbox list read as a monotone wall** — every visitor row identical because
   `Avatar` colors hash the display NAME and all demo rows share one generic name.
   **Fix (orchestrator + Task 9-b)**: `Avatar` gained an optional deterministic
   `seed` prop (hash `seed ?? name`); inbox list rows / chat header / details lead
   card pass `seed={conv.id}` — one conversation keeps one stable hue across panes,
   locale/reload-proof, same curated AA palette, zero deps.
6. **Landing hero demo card blank at first paint** (and blank mid-loop): script
   state started `visible=0`, so nothing rendered until THINK_MS after hydration.
   **Fix (Task 9-c)**: init `visible=1` + loop restarts to 1 (never 0). Follow-up
   (orchestrator): the opener bubble dropped its framer-motion entrance so SSR
   paints it at full opacity — card is alive from first byte, pre-hydration.
7. **Console error on every static bubble**: "Received `false` for a non-boolean
   attribute `initial`" — `Bubble`'s dynamic `Comp = animate ? motion.div : "div"`
   forwarded motion-only props to the plain div (pre-existing latent bug; surfaced
   by fix 6 making line 1 static for everyone). **Fix**: two explicit branches —
   motion.div with motion props, plain div without. Console clean on reload.

## Non-issues verified (honesty log)

- `"$US 0.00"` in AR = correct bidi rendering of `Intl ar-SA` "0.00 US$" — not a bug.
- "يظهر 2 من 2" agents count — correct (misread at screenshot resolution).
- Billing plan feature wrap — already `items-start`; no change needed.
- Dev-server died twice during verification (silent OOM, clean log before death —
  known environment pattern); restarted, unrelated to code changes.

## Verification (real outputs)

- `bunx tsc --noEmit` → 0 errors · `bun run lint` → 0 errors (11 pre-existing warnings)
- `bunx vitest run` → 300 passed (incl. i18n parity; ops.ts +2 keys, ar 292 = en 292)
- Browser AR×EN × light×dark × desktop+390px: overview trend line + compact KPIs,
  analytics chips `سمر ×1`/`sell ×1`, inbox varied hues, landing opener at first
  paint + clean console, zero horizontal overflow on all touched surfaces.
