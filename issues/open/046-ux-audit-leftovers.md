---
name: "UX audit leftovers — help-view i18n, session management, legal content, dashboard footer"
id: "ISSUE-046"
labels: ["epic:product-quality", "agent-ready", "priority:low"]
depends_on: ["ISSUE-022"]
milestone: "v1.0-readiness"
---

# ISSUE-046 — UX audit leftovers (full-app audit, 2026-11 batch)

## Overview
A full-application audit (all 13 dashboard views, 80 API routes, public surface,
design system, a11y) wired every broken/missing interaction in batches
`e681d73` + `23c9a07`. This issue tracks the remaining items that were
**deliberately deferred** — each is a real gap found by the audit, none is a
regression.

## Current State & Identified Gap
1. **help-view i18n migration** — `src/components/app/help/help-view.tsx`
   keeps ~200 lines of bilingual `CATEGORIES`/`COPY` inline (t() cannot return
   arrays today). Once ISSUE-022 lands dict-array support (or an extraction
   helper), migrate this copy so the parity checker can see it. NOTE: the
   Developer API category added in `23c9a07` documents the REAL `/api/v1`
   contract (`publicId` + `message`, scope `messages:send`, 30 req/min/IP) —
   keep the copy truthful when migrating.
2. **Session management UI** — password change / 2FA enable / reset already
   revoke other sessions server-side, but users cannot SEE or revoke sessions.
   Needs `GET /api/auth/sessions` + a "signed-in devices" card in
   Settings → Security.
3. **Legal pages content** — `/legal/privacy` + `/legal/terms` render a single
   paragraph behind an explicit "مسودة للمراجعة القانونية" DRAFT badge
   (`marketing.ts` legalPrivacyBody/legalTermsBody). Real PDPL-informed text
   must come from legal review, not from an agent — keep the badge until then.
4. **In-app footer** — the dashboard has no footer with legal links
   (privacy/terms live on marketing pages only). Candidate: compact links row
   in the sidebar bottom + `mt-auto` semantics.
5. **Inbox details pane fan-out** — `inbox-view.tsx` fetches the FULL leads and
   appointments lists and filters client-side per conversation
   (inbox-view.tsx:~274-296). Server-scoped lookup (`?conversationId=`) on both
   list routes removes two full-list fetches per selection.
6. **Help public page duplication** — `/help` (server page, inline COPY) and
   the in-app help view drift independently; single-source the FAQ content.

## Target Files & Path Scope
- `src/components/app/help/help-view.tsx`
- `src/app/api/auth/sessions/route.ts` (new, with ISSUE-013 patterns)
- `src/components/app/settings/settings-view.tsx` (SecurityTab)
- `src/lib/i18n/dicts/marketing.ts` (legal bodies — legal review input)
- `src/components/app/app-shell.tsx` (footer row)
- `src/app/api/leads/route.ts`, `src/app/api/appointments/route.ts`,
  `src/components/app/inbox/inbox-view.tsx`

## Implementation Constraints
- No invented features: each item maps to an audit finding in this file.
- The in-app footer must keep the sticky/push semantics (`mt-auto`), never
  overlay content.
- Session list must never expose token hashes; show device hint + last-seen.
- Do not write legal text without review sign-off (badge stays).

## Agent Self-Verification Commands
```bash
bun run typecheck && bun run lint && bun run test
curl -s localhost:3000/api/health | head -c 120
```

## Acceptance Criteria
- [ ] help-view copy lives in the dict pipeline (parity checker passes)
      — still blocked on ISSUE-022 dict-array support
- [x] Settings → Security lists sessions with revoke — DONE 2026-11-14
      (see Progress note below)
- [ ] Legal pages carry reviewed text (or stay behind the DRAFT badge by
      design) — legally blocked by design; badge stays
- [x] Dashboard has in-app legal links — DONE 2026-11-14
- [x] Inbox details pane no longer fetches full lists — DONE 2026-11-14

## Progress — 2026-11-14 batch (items 2, 4, 5 delivered + browser-verified)

1. **Session management UI (item 2)** — `GET /api/auth/sessions` (30/min
   per-user limit, per-user expired-row sweep, DTO `{id, createdAt,
   expiresAt, current, device}` — tokenHash never leaves the server) +
   `DELETE /api/auth/sessions/[id]` (owner-scoped 404, current-session
   revoke routes through `destroySession()` for proper cookie clearing,
   `AUTH_SESSION_REVOKE` audit action). New additive `Session.userAgent`
   column captured at the 3 createSession call sites → device hint
   ("Chrome · Windows"-style, zero-dep parser). Settings → Security gained
   the full-width "الأجهزة المسجّل دخولها" card (TanStack Query, confirm
   AlertDialog, toast, skeleton/error states, >6 rows scroll). i18n keys in
   `authfix.ts` both locales (parity green). Tests:
   `tests/integration/session-management.test.ts` (6 tests incl. cross-user
   isolation + no-tokenHash-in-response).
   DEVIATION from the original constraint text: "last-seen" is NOT
   displayed — no reliable per-request last-used data exists and writing it
   on the auth hot path was rejected; the card shows createdAt/expiresAt +
   current badge instead. Device hint is captured at creation only (a
   session's true device identity can drift post-creation — acceptable,
   documented here).
2. **In-app footer (item 4)** — compact legal links row pinned to the
   sidebar foot via `mt-auto` in `app-shell.tsx`, reusing the existing
   `landing.footerPrivacy/footerTerms` keys (zero new dict keys); renders
   in the desktop aside AND the mobile Sheet, never overlays content.
3. **Inbox fan-out (item 5)** — `conversationId` param (trim+slice64) on
   `GET /api/leads` + `GET /api/appointments`; inbox-view hooks now fetch
   server-scoped pages (`["leads", { conversationId }]` /
   `["appointments", "inbox", selectedId]`); deprecated `list()` wrapper
   types widened to match. Tests: `tests/integration/
   inbox-scoped-lookup.test.ts` (5 tests incl. tenant scoping + unscoped
   envelope regression).

Verification of the batch (all executed): typecheck 0 · lint 0 errors ·
**289/289 vitest** · curl matrix (list → revoke victim 401 / survivor 200 /
gone id 404 / unknown 404; scoped leads/appointments positive + empty +
unscoped regression) · browser :3000 (AR light + dark, EN, 390px): devices
card render + revoke dialog + toast + row removal, sidebar legal row in
aside + mobile Sheet, scoped `?conversationId=` fetches in the network log
+ refetch on conversation switch, scrollWidth 390 = viewport, impeccable
detect `[]` on all three touched UI files.

## Context & Hints for AI Agents
Everything else from the audit is DONE and browser-verified; do not re-open
fixed items (knowledge upload route, webhook test route, lead edit, origins
editor, appointments offset pagination, agent delete gating, wizard dead
inputs). Start by reading `git show 23c9a07 --stat` for the audit batch map.
