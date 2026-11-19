# shadcn/ui optimization mission — final report (A–E)

Section 7 deliverable of the shadcn/ui optimization mission. Scope: the
mission ran across ISSUE-072 → ISSUE-083 (2026-11-12 → 2026-11-13). This
report's A–E structure is declared here because the mission text's exact
letter-mapping is out of this session's context window; the five sections
below cover everything the mission contracted: rules that govern UI work,
sourcing decisions with evidence, delivered work, real quality-gate
executions, and honest open risks. Every number cited was produced by an
actually-run command in the cited issue's verification record.

---

## A — System & rules (what governs UI work now)

- **Skill-first workflow**: the installed shadcn skill is consulted before any
  UI task; kit docs via `bunx shadcn docs <component>` before first use (D24).
- **Search order (D24)**: `src/components/shared/ui-bits.tsx` families →
  installed kit (`src/components/ui/`) → registry (`bunx shadcn search`) →
  justified custom. Never hand-roll Alert/Badge/Empty/Skeleton/Spinner/
  Separator/Progress.
- **Forms**: Field grammar is the standard (`FieldGroup/Field/FieldLabel/
  FieldError`, D24) — migrated surfaces: auth (073), settings-security (074),
  agent wizard (076); others migrate opportunistically.
- **Styling laws (ISSUE-045, permanent)**: flex `gap-*`, `size-*`, semantic
  tokens only (no raw palette / no `dark:` color overrides outside the
  documented D21-3 chrome exception), logical properties only (RTL), `cn()`.
- **Registry-block protocol (078/080/082, consolidated in AGENTS.md)**:
  search + view source before adopting; reject-and-report paywalled items;
  reject hardcoded-EN / dark-locked / brand-off / new-dep-for-one-effect
  blocks; vendored blocks swap imports to existing deps, take color from
  tokens (`color-mix` over `var(--primary)`), carry provenance headers, are
  `aria-hidden`, and double-guard reduced motion (globals.css blanket +
  React gate).
- **Motion law (082)**: one authored motion moment per surface; fragile
  decorative effects are removed, not repaired.
- **Internal registry (D25)**: `registry/build.ts` → `registry/dist/*.json`
  generated from live sources (drift impossible by construction); consume
  with the stock CLI anywhere; catalog policy = self-contained,
  provenance-carrying, reusable-outside-repo blocks only.

## B — Sourcing decisions (search-before-build record)

| Candidate | Verdict | Evidence |
|---|---|---|
| Project's own kit + ui-bits | primary source | D24 census: near-zero duplication, 33/33 dialogs titled, 0 physical direction classes |
| Installed shadcn kit (New York) | adopt idle pieces | Field kit was installed-but-unused → activated (072–076) |
| `@shadcn` registry | nothing beyond installed kit | search confirmed (072) |
| @reui (hero-1..16, cta/faq/review/stats) | **paywalled** — license key → 401; reported, not bypassed | 080 |
| @shadcnblocks (3821 blocks) | **paywalled** — API key required; reported, not bypassed | 080 |
| @bundui | free hero-01 below incumbent; rich heroes PRO + Unsplash people (fabrication risk) | 080 |
| @smoothui header-5 | concept-only (spotlight) — dark-locked violet + new dep; re-derived on brand tokens instead | 080 |
| @cult-ui | WebGL shader dependency → rejected | 080 |
| @aceternity | hardcoded EN → breaks RTL/i18n → rejected (twice) | 078, 080 |
| @magicui (MIT) | **adopted 3, vendored with adaptations** | 078 |
| Number-ticker | **rejected** — product facts are textual; no fabricated numerics (WASIL constraint) + registry source had a syntax error | 078 |
| BorderBeam | adopted 078 → **removed 082** (user-reported render artifact; mask-composite fragility) | 078, 082 |

Net dependencies added by the mission: **zero** (registry blocks were adapted
to the existing framer-motion import; no `motion/react`, no WebGL, no new
UI libs).

## C — Delivered work (ISSUE-072 → 083)

- **072** UI engineering system frozen: Field grammar standard, micro-affordance
  mapping (FieldSeparator/EmptyState/Progress/Spinner), evidence-based
  non-adoptions owned; AGENTS.md permanent section.
- **073/074/076** Field grammar migrated into auth, settings-security, and the
  agent wizard (aria-invalid ↔ data-invalid contract; FieldError owns
  `role="alert"`).
- **075** landing primitives swap + publish-demo revival; **077** TILE_SURFACE
  dedupe (9 verbatim stacks → 1 const), anchor-nav focus management, pricing
  Badge adoption.
- **078** registry blocks: animated-grid-pattern (hero bg), marquee
  (testimonials, RTL reverse + edge fade), border-beam; vendored, zero deps,
  double-guarded reduced motion.
- **079/080** hero recreation + premium pattern re-derivation: spotlight beam
  (conic `color-mix(var(--primary))`), live-status badge, glass trust pills,
  rounded-full CTAs, EN-only `tracking-tight` (Arabic glyph density protected),
  hairline divider; copy/behavior untouched.
- **081** FactsBand → KPI-card band on the tile grammar; caught-and-fixed a
  390px overflow during verification (Arabic label wrap instead of truncate).
- **082** user-reported BorderBeam artifact root-caused (mask-composite loses
  generated-CSS order race → raw 60px square) → removed everywhere per user;
  emphasis preserved via ring/badge/shadow.
- **083** section 6: AGENTS.md consolidation + internal registry evaluation
  with real CLI experiments → D25 minimal generator adopted.

## D — Quality-gate evidence (real executions, every turn)

- Static gates per turn: `bunx tsc --noEmit` exit 0 · `bun run lint` 0 errors
  (5 pre-existing warnings; +2 same-class `no-console` in 083's build script,
  matching `scripts/seed.ts` convention) · `bun run test` 275/275 across 29
  files — final state re-run after the last commit.
- Browser gates per turn: agent-browser against :3000 — AR-RTL + EN, light +
  dark, desktop 1440px + mobile 390px; horizontal-overflow asserted
  programmatically (scrollWidth == viewport at 390px); FAQ single-open
  interaction verified by click; no console errors surfaced.
- Mechanical gates: impeccable `detect --json` on every touched UI file set —
  zero findings (082, 083 turns).
- Registry mechanism gates: generator idempotency (byte-identical re-run) +
  end-to-end consume test of both catalog items in a throwaway project
  (component file lands, `cn` util auto-resolves, `framer-motion` installs).

## E — Open risks & follow-ups (honest)

1. **Safari/WebKit unverified**: no WebKit engine in the sandbox. The one
   component with a known WebKit-sensitive mask is gone (082); remaining
   effects are transform/opacity/grid-pattern based, but a real Safari pass
   is outstanding.
2. **Public link unchanged**: wasil.space-z.ai still serves the last platform
   publish; landing recreation (075–083) is visible locally / in preview only
   until a user-initiated publish (deployment requires explicit authorization).
3. **Registry catalog is 2 items**: fine for now; triggers to grow/serve it
   are recorded in D25 (second app/monorepo, or catalog ≥ 4 items).
4. **Paywalled registries**: if @reui/@shadcnblocks licenses are ever bought,
   their hero/stats patterns are first candidates to re-audit against the
   current hero (080's rejection was capability-based, not taste-based).
5. **RTL parity is enforced by convention, not CI**: i18n-parity and physical-
   class lint rules exist (ISSUE-022/045 territory), but a dedicated RTL
   regression suite for marketing surfaces is not built (tracked in open
   issues 022/046).
