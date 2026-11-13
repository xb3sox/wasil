---
name: "Landing adopts shadcn Badge/Separator primitives + publish chain verified live + demo seed self-collision fixed"
id: "ISSUE-075"
labels: ["epic:product-quality", "agent-ready", "priority:high"]
depends_on: ["ISSUE-072", "ISSUE-071"]
milestone: "v1.0-readiness"
---

# ISSUE-075 — Landing shadcn primitives + publish chain live-verified + demo seed fix

## Overview

Three-part round: (1) the shadcn UI engineering mission's landing-page batch —
audit-first (Phase 1, no code changes), then surgical primitive adoption;
(2) the publish chain (ISSUE-071 v5.0 architecture) verified END-TO-END for the
first time — first successful production build + artifact swap on :3000;
(3) root-cause fix for the dead public demo widget (`pub-4`), which turned out
to be a seed self-collision bug, not a prewarm config error.

## Part 1 — Landing page shadcn primitive adoption

Phase 1 audit evidence (CLI `shadcn info`, 54 components inventoried, all 7
marketing files read): the landing was already token-clean (0 raw palette
colors, 0 `space-x/y` outside upstream ui files) and a11y-rich. Gaps found
against the official skill rules were primitive-shaped, not design-shaped:

- `legal-page.tsx`: raw `<hr className="my-8 border-border">` → `Separator`
  (Radix, pixel-identical `bg-border` 1px).
- `sections.tsx` SiteFooter: `border-t` on the bottom-row container →
  `<Separator className="mt-10" />` + padding moved to the row.
- `sections.tsx` SectionHead eyebrow: hand-rolled chip span → `Badge` with a
  new canonical **`soft` variant** in `badge.tsx` cva
  (`border-transparent bg-primary/10 text-primary`) — the shadcn way to own
  recurring tinted chips; shape kept via className (`rounded-full px-3 py-1
  font-bold`).
- `hero.tsx` + `sections.tsx` FinalCta: dropped redundant `size-4` on
  `<ArrowRight>` inside `Button` — `button.tsx` auto-sizes svg icons via
  `[&_svg:not([class*='size-'])]:size-4`; `flip-rtl` retained.

**Deliberate non-changes (inspected, documented):** the 7 hand-rolled
`rounded-2xl` marketing cards keep `article`/`figure` semantics + the D20
marketing scale exception (Card conversion = heavy className overrides for
zero visual gain); Comparison stays a responsive grid (mobile-stacked beats a
`Table` conversion); HeroChat stays a decorative `role="img"` motion mock
(chat primitives target real conversation UI); Pricing "Popular" pill stays a
plain span (Badge `default` would inject hover behavior a static decorative
pill must not have).

## Part 2 — Publish chain verified end-to-end (pub-3)

State found: NO standalone artifact existed → `serve-production.sh` fell back
to legacy dev → dev bloated to 2GB anon → v4-era memory-guard restarts every
few minutes → the public link flapped dark.

Executed the v5.0 coordination live: `bun run build` → watchdog detected the
build, stopped the dev donor, WAL-checkpointed the DB → **first successful
production build** (Turbopack memory limit 512MB, route table emitted) →
`build finished — swapping :3000 to the fresh artifact` → production
standalone serving.

- Prod server RSS: **213MB** (dev was ~2000MB); box used dropped 1771MB →
  ~720MB.
- Zero watchdog restarts since the swap; single watchdog lineage (PID matches
  `dev-watchdog.pid`).
- `/` 200 in 25ms · `/login` 200 · gateway `:81` 200 · health
  `{"ok":true,"checks":{"db":"up"}}` at 1ms.
- Publish builds now always have headroom (the ISSUE-071 design goal).

## Part 3 — Demo seed self-collision fixed (pub-4 root cause)

Symptom: prewarm `/api/widget/public-demo/config` → 404 every boot; the
landing "Try the agent" widget was DEAD (config endpoint 404); DB had
**0 orgs / 0 users / 0 agents**.

Root cause (deeper than a wrong prewarm route): `seedDemoData()`'s
conversation specs create contacts for personas that later appear in
`leadSpecs` — the leads loop blind-`create`d the same `(orgId, phone)` →
`P2002` aborted the seed mid-run → `ensureDemoData`'s concurrent-seed
recovery (any `P2002` → return org+user) **reported success on the truncated
dataset**: 0 leads, 0 appointments, 2 personas missing.

Fix (`src/lib/server/demo.ts`): the leads loop reuses the existing contact
(`findFirst` by orgId+phone) instead of blind-create; null-phone personas
still create directly. Healed the live DB (wipe demo org+users → re-seed):
leads 0→5, appointments 0→4, contacts 7, agents 2 (`public-demo` ACTIVE).

**Verification:** widget config 200 with full Arabic widget config; session →
message end-to-end returns an SSE stream (`meta` with RAG sources from the
seeded shipping FAQ → `delta` frames) — the frozen SSE contract intact;
`/chat/public-demo` 200; all prewarm routes healthy (only
`/api/notifications` 401 = expected unauthenticated).

## Verification (all actually executed)

- `bun run typecheck` exit 0 · `bun run lint` 0 errors (5 pre-existing
  warnings) · `bun run test` **275/275** (twice: after the landing batch and
  after the seed fix).
- agent-browser E2E on the landing (AR-RTL default): hero renders, Badge
  `soft` eyebrows pixel-identical, footer Separator identical, EN switch
  (`dir` flips ltr), dark mode, FAQ accordion `expanded=true`, pricing CTA →
  `/login?mode=signup`, 390px mobile, **zero console/page errors**.

## Do Not Modify

- Frozen contracts: health keys, SSE frame grammar, `API_ERROR_CODES`,
  CSRF/orgId/webhook-HMAC/quota invariants.
- `ensureDemoData`'s P2002 concurrent-seed recovery (still correct for
  simultaneous boots — the fix targets the within-seed self-collision).
- Deliberate non-changes listed in Part 1 — do not "finish" them without a
  new audit round.
