# Performance baseline & budgets (ISSUE-024)

Budgets gate in CI: `bun run perf:budget` (scripts/perf-budget.ts) fails the
verify job when a ceiling is breached. **Rule (not code): a PR that moves a
budget in `perf-budgets.json` MUST update this document in the same commit**
— a budget nobody can justify gets bypassed.

## Recorded baseline — 2026-11-16

| Metric | Value | Unit | Source |
|---|---|---|---|
| Shared root floor (every route pays it) | **159.0 KB** | gzip | `build-manifest.json` rootMainFiles (6 chunks) + polyfill (1 chunk) |
| Total client JS tree | **1033.3 KB** | gzip | all 45 `.js` files under `.next/static/chunks/` |
| Heaviest chunks | 179.9 / 168.9 / 143.0 KB | gzip | hashed Turbopack chunks (framework + SPA code-splitting) |

### Measurement method & environment (comparability contract)

- **Build**: production `bun run build` (Next.js 16.1.3, Turbopack, React 19,
  Bun 1.3.14), `DATABASE_URL=file:./baseline-build.db`, `DEMO_MODE=false`,
  dev server stopped first (D18b: never build beside the dev server).
- **Metric**: gzip transfer estimate — `zlib.gzipSync` over each chunk file,
  summed. Disk-uncompressed sizes run ~2.5–3× higher.
- **Reproduce**: stop dev/watchdog → `bun run build` → `bun run perf:budget`.
  CI runs the same script in the verify job after its own build (fresh
  artifacts every run — the gate there is the live one).

### Why these two metrics (honest limitation)

The ISSUE-024 spec assumed Next 14/15 behavior: a per-route `First Load JS`
table or `app-build-manifest.json`. **Next 16 Turbopack emits neither** —
the build table has no size columns and no per-route client manifest exists
in the artifacts. The gate therefore measures the artifacts directly:

1. **Shared root floor** — the client JS every app-router route downloads
   before any page code (framework + root layout). Guards the floor against
   framework/layout bloat.
2. **Total client JS tree** — the whole client chunk tree. Any route's
   regression trips this gate, which is the practical protection for the D2
   single-route-SPA risk (86/225 files are client components).

Per-route attribution is genuinely unavailable on this toolchain today. When
Next restores a per-route client manifest (or builds move off Turbopack),
extend `scripts/perf-budget.ts` with a per-route table — do not bypass the
gate instead.

## Budget table

| Budget | Ceiling | Baseline | Headroom rationale |
|---|---|---|---|
| `sharedRootBudgetKB` | **190 KB** | 159.0 | +19.5%: absorbs React/Next framework churn and root-layout client additions; tight enough that adding a heavyweight client dep to the root layout turns CI red. |
| `totalClientBudgetKB` | **1150 KB** | 1033.3 | +11.3% (~117 KB ≈ one medium feature chunk): room for real feature work, catches anything grosser (a heavyweight chart/editor dep, an un-tree-shaken icon barrel, accidental double-loading). |

### Drift note (2026-11-20, ISSUE-129)

`mission/state.json` EV-21-1 (2026-11-17, commit `24b4723`) measured the
client tree at **1083.7 KB** gzip — ~50 KB above this 2026-11-16 baseline
(the ISSUE-116–126 feature wave landed between measurements). Effective
headroom vs the 1150 KB ceiling is now ~6%, not the +11.3% recorded above.
Re-measure and re-baseline at the next platform publish (D18b forbids
sandbox builds); if the trend continues, move the budget only with a
same-commit justification per the rule at the top of this file.

## Lab metrics (LCP / INP / CLS) — recorded procedure, numbers pending

The spec's lab metrics need a throttled browser profile against a production
build; no lab run exists in this environment yet, so **no LCP/INP/CLS numbers
are recorded here — none are invented**. Procedure for the first lab run:

1. Serve the production standalone locally (dev server off):
   `DATABASE_URL=file:./db/custom.db bun .next/standalone/server.js`.
2. Desktop profile: Chrome DevTools performance panel, CPU 4× slowdown + Fast
   3G (landing) / no throttle (dashboard, authed via demo login
   `demo@wasil.ai` — D10; record the login step, it seeds first-load state).
3. Record LCP, INP, CLS for `/`, `/chat/public-demo`, `/help`, dashboard shell
   (3 samples each, report median). Indicative budgets from the spec:
   landing LCP ≤ 2.5 s; CLS ≤ 0.1; INP ≤ 200 ms — land the exact values in
   `perf-budgets.json` once a real run exists (with this doc updated in the
   same PR, per the rule above).

## Image & font audit (spec req 4)

- **Images**: 3 raw `<img>` elements with alt text across the public surface;
  zero `next/image` usage. No oversized unoptimized images found in `public/`
  (largest assets are icons/logos under ~40 KB). `next/image` + sharp are
  available; adoption belongs to ISSUE-035 — recorded here as handoff.
- **Fonts**: loaded via the Google Fonts `<link>` in `src/app/layout.tsx`
  (IBM Plex Sans Arabic + Inter) — render-blocking, and the repo's one
  standing lint warning (`@next/next/no-page-custom-font`). Subsetting
  status: IBM Plex Sans Arabic ships its full weight set via Google's
  unicode-range splitting, so only used subsets download in practice; a
  `next/font` migration + weight audit belongs to ISSUE-035 — handoff
  recorded here. Re-baseline after ISSUE-035 lands (ordering per spec req 5).

## Related

- Gate script: `scripts/perf-budget.ts` · config: `perf-budgets.json`
- CI wiring: `.github/workflows/ci.yml` verify job, step "Perf budgets"
- Out of scope: server latency (ISSUE-019), widget.js size (ISSUE-025),
  font/image migration (ISSUE-035)
