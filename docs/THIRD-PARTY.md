# Third-Party Sources — WASIL AI

Notices for vendored/adapted third-party code and registry blocks. Every item
below was installed via the shadcn CLI into this repo and re-authored through
our token grammar (colors, icons, RTL logical utilities, i18n). Upstream
styling is intentionally NOT preserved verbatim; structure/patterns are.

## Wave P23 (block integration) — 2026-11-22

| Source | Items | License | Notes |
|---|---|---|---|
| shadcn/ui (official registry) | `sidebar-07`, `login-03`, `signup-03` | MIT | Scaffolds at `src/components/{app-sidebar,nav-main,nav-projects,team-switcher,login-form,signup-form}.tsx` — patterns ported into `app-shell`/`shell/*` and `marketing/login-view.tsx` |
| blocks.so (Ephraim Duncan) | `onboarding-01`, `stats-10` | Free public registry; no explicit license field in registry payload — verify before redistribution | `src/components/onboarding-01.tsx`, `src/components/stats-10.tsx` — patterns re-authored into `app/onboarding/*` and `analytics/kpi-tile.tsx` |
| efferd (efferd.com registry) | `integrations-4`, `features-6`, `dashboard-3`, `pricing-4` (+ deps `app-shell-3`, `indicator`, `formater`) | Free public registry; no explicit license field in registry payload — verify before redistribution | Scaffolds at `src/components/*.tsx` (dashboard set, pricing-section, feature-section, integrations, …) — patterns re-authored into marketing sections, analytics view, integrations tab |
| chatcn (chatcn.dev) | `run-inbox`, `slash-menu`, `quick-replies`, `stat-card`, `usage-meter` (+ transitive `mention-menu`, `background-run`, `popover`, `spinner`, `kbd`, `inline-chip`, `button`) | MIT | Vendored at `src/components/ui/chatcn/*`, hooks at `src/hooks/use-chatcn-*`. chatcn's own CSS token sheet was NOT vendored — chatcn-* classes are mapped to our theme tokens during adaptation |

### New npm dependencies (all MIT)

- `cobe` — globe renderer (features bento tile)
- `motion` — animation runtime (pricing-4 number transitions)
- `@number-flow/react` — animated price numbers (pricing-4)
- `@tabler/icons-react` — pulled in by the efferd registry payload; used ONLY
  by unadapted reference scaffolds, never in shipped code (shipped surfaces
  are lucide-only per design law)

### Earlier waves

- **C1 (P19):** chatcn `security.ts` (MIT) — sanitizer, vendored + patched;
  Vercel AI Elements `sources.tsx` (Apache-2.0) — citation cards, re-authored.

### Known deviations / honesty notes

- efferd + blocks.so registry payloads carry no machine-readable license
  field. Both sites publish the blocks freely via the shadcn registry
  protocol. The unadapted reference scaffolds they installed at
  `src/components/` root (36 files: `dashboard.tsx`, `pricing-section.tsx`,
  `nav-*`, `stats*`, …) were REMOVED in the P23 review pass (MS-32
  remainingWork) after a transitive-reachability check proved zero imports
  from shipped routes — the repo no longer redistributes their verbatim
  code, only our re-authored derivatives (token grammar, Lucide icons, RTL
  logical utilities, i18n), which are ours. `@tabler/icons-react` (pulled
  in by the efferd payload, never used by shipped code) was dropped with
  them.
- chatcn scaffolds remain vendored at `src/components/ui/chatcn/` — MIT, and
  actively imported by the shipped inbox, so they are not dead code.
