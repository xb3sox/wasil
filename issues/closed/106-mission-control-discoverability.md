---
name: "Mission Control discoverability — labeled sidebar + topbar entries (was pill+⌘K only)"
id: "ISSUE-106"
labels: ["epic:repo-governance", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: ["agent"]
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-106 — Mission Control discoverability: labeled sidebar + topbar entries

## Overview
User-reported: "still not see mission control." The D27/D35 system was reachable
only through (a) a small floating pill pinned to the bottom-end corner and
(b) a hidden ⌘K palette item — both easy to miss, and neither exists on the
marketing landing (MC is console-only by design). No labeled, scannable entry
point existed anywhere in the shell chrome.

## Current State & Identified Gap
- `mission-widget.tsx` renders a subtle pill (`fixed bottom-4 end-4`); the only
  other trigger was the ⌘K palette ("Open Mission Control"). Zero text-labeled
  chrome entries.
- `NAV`/`SidebarNav` had no Mission item; adding one to the NAV table would
  have broken the single-source contract (D32: items map 1:1 to routed `View`s
  with deep-link role gating) because Mission Control is a session sheet, not
  a routed view.

## Change
- `app-shell.tsx`: dedicated **sidebar entry** (kit `SidebarMenuButton`, Radar
  icon, `isActive={missionOpen}`, tooltip mirroring the nav's physical-side
  rule) rendered as a `SidebarGroup` AFTER `SidebarNav` — deliberately outside
  the NAV table, so the View deep-link gate and NAV single-source contract are
  untouched; plus a **topbar button** (labeled ≥ md, icon-only below, same
  session flag, `aria-haspopup/expanded`).
- `core.ts` dicts: one new key pair `nav.mission` ("مركز المهمة" / "Mission
  Control") — added to BOTH locales, parity preserved. Reuses the existing
  session-level `missionOpen` store flag (ISSUE-105); the widget stays the
  sole panel renderer.

## Verification (evidence)
- `bun run verify` exit 0: lint 0 errors / 20 warnings (pre-existing),
  `tsc --noEmit` clean, **371 passed / 2 todo** (baseline parity — includes
  `i18n-parity` 1399=1399 and `mission-route`/`mission-compute` pins).
- Browser E2E (agent-browser, production artifact on :3000): fresh session →
  landing → login (`demo@wasil.ai`) → console shows **both** labeled entries;
  sidebar click opens the MC sheet (`[role=dialog]` true) with full truth data
  (readiness overview, next action, four dimensions, risks); Escape closes;
  topbar button re-opens; mobile 390px: topbar entry visible (36px icon-only,
  inside viewport) and opens the sheet; AR (`مركز المهمة`) and EN ("Mission
  Control") both render. Zero page errors across the whole flow.
- Screenshots: `/tmp/mc-discover-1.png` (console + topbar entry), `/tmp/mc-discover-2.png`
  (panel open via sidebar entry, AR RTL), `/tmp/mc-mobile-topbar.png`,
  `/tmp/mc-mobile-panel.png`.
