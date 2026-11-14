---
name: "Auth as a dedicated /login page — expert-panel decision (dialog retired)"
id: "ISSUE-053"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:high", "ux"]
depends_on: ["ISSUE-052"]
assignees: []
milestone: "v1.0-readiness"
github: ""
---

# ISSUE-053 — Dedicated `/login` page replaces the auth dialog

## Overview
User directive: "fix this auth component do review and fix all current issues and
bugs in it please", followed by "which is better to have it as its or as new page.
assign world class expert product team to review and decide the best" — i.e. the
shape decision (dialog vs dedicated page) was delegated to an expert panel before
implementing the auth-surface fix.

## Decision process (two independent expert briefs, run in parallel)
- **2-a Product/UX brief — verdict (B): dedicated `/login` page, dialog deleted.**
  Grounds: the modal is structurally wrong for this panel's density (comment
  ledger at `landing.tsx:74–78` documents repeated phone-clipping bugs patched
  with `max-h-[85dvh]` + nested scroll); email deep links are task flows that
  landed on a marketing page with a popup and a **latent dead-end — a signed-in
  user clicking their own reset link had the token silently ignored**; form-in-
  dialog is the established antipattern for multi-field multi-state forms on a
  mobile-first (Gulf SMB) audience; password managers need URL identity; B2B
  trust norm is a branded full page; `AuthPanel` has zero Dialog imports (already
  standalone) and `CreateOrgPanel` is the in-repo full-screen precedent.
- **2-b Architecture brief — verdict (C): page + keep modal, server-side legacy
  redirect, no `useSearchParams` (hydration trap) — pass server-awaited params as
  props; `window.location.assign` post-auth handoff (the `["me"]` QueryClient
  cannot cross the route boundary); `no-store` on `/login`; redirect loop
  structurally impossible; test blast radius zero (no URL assertions in tests).**
- **Synthesis — (B) adopted.** The panel agreed on every technical point; the only
  divergence was keeping the modal for marketing CTAs. Broken toward deletion:
  the modal container IS the root cause of the recurring bug class the user kept
  reporting; one surface halves QA (AR/EN × modes × viewports); soft `router.push`
  keeps back-to-landing instant; industry norm for B2B SaaS is a dedicated page.

## Fix (branch `fix/issue-052-auth-login-page`)
- **New `src/app/login/page.tsx`** (server): `wasil_lang` cookie → `initialLang`
  (same SSR contract as `/`); signed-in gate — session AND no task param →
  `redirect("/")`, reset/verify/invite links complete their task first; deep-link
  params passed as **props** into the panel (SSR/hydration agreement, no
  `useSearchParams`); `robots: noindex`; metadata title/description.
- **New `src/app/login/login-client.tsx`** (client): provider stack mirroring
  AppRoot (QueryClient + ThemeProvider + I18nProvider + RadixDirectionBridge +
  CloseLabelBridge); full-page layout — back-to-home link (logical direction via
  `flip-rtl`), language toggle, centered card, soft brand wash. No max-height,
  no nested scroll container — the entire dialog bug class is deleted.
- **`auth-panel.tsx`**: optional `initialMode/initialInviteToken/initialResetToken/
  initialVerified` props (window params remain the fallback); mode also accepts
  `?mode=signup|forgot`; heading promoted `h2` → `h1` (page-primary content);
  `applyMe` handoff — on `/login` a successful auth `window.location.assign`s to
  `"/" + viewToQuery(landing)` (role-aware landing preserved via AppShell boot).
- **Legacy email links (already in inboxes)**: `src/app/page.tsx` server-redirects
  `/?reset|invite|verified=TOKEN` → `/login?<same>` before render (Next 16 streams
  an RSC `NEXT_REDIRECT;replace` — the client router navigates before first paint;
  zero client JS needed in browsers).
- **Link builders repointed**: `forgot-password` → `/login?reset=`, `team/invite`
  → `/login?invite=`, `verify-email` constants → `/login?verified=1|0`,
  `settings-view` copyable invite link → `/login?invite=`.
- **CTA wiring**: landing CTAs navigate instead of opening a dialog —
  `openAuth(intent?)` → `/login?mode=signup` for start-free CTAs (header, hero,
  pricing, final CTA, mobile sheet) and `/login` for sign-in/demo CTAs; prop type
  `(intent?: "signup") => void`; dialog + auto-open effect removed from
  `landing.tsx`; unused `landing.authDialogTitle/Desc` keys removed.
- **`next.config.ts`**: `Cache-Control: no-store` on `/login` (PATH-keyed
  intermediary must never pin the signed-in gate's 307).
- **i18n**: new `authfix.backHome` (AR/EN); demo grid, 2FA, per-field error
  mapping, autocomplete attributes untouched (ISSUE-052/049 work preserved).

## Evidence
- `bun run lint` → 0 errors (5 pre-existing warnings); `bunx tsc --noEmit` → 0;
  `bun run test` → **139 passed + 2 todo = 141** (baseline identical).
- Health `{"ok":true,...,"db":"up"}`.
- Legacy link: `/?reset=x` streams `NEXT_REDIRECT;replace;/login?reset=x;307`;
  browser (agent-browser) navigates to `/login` and shows the reset form with the
  token consumed and URL cleaned (`/tmp/i052-legacy-reset.png`).
- `/login` AR-RTL desktop: full panel — brand mark, h1, LTR email/password groups
  inside RTL page, inline forgot link, 2-col persona grid, copy chip, no scroll
  budget (`/tmp/i052-login-ar.png`); EN via toggle (`/tmp/i052-login-en.png`);
  mobile 390×844 renders 1-col grid, nothing clipped (`/tmp/i052-mobile-ar.png`).
- Intent CTA: landing "Start free" → `/login?mode=signup` (name+org+email+pw
  fields present); "Sign in"/demo → `/login`.
- Demo persona end-to-end: owner persona click → `/?view=overview` app shell
  (handoff via `assign` + AppGate loader, no landing flash).
- Signed-in gate: authenticated session opening `/login` → redirected to `/`.
- Console clean on `/` and `/login` after reload (an earlier "1 Issue" overlay was
  an HMR Fast-Refresh artifact from an interim debug edit, gone on fresh load).

## Ops note (sandbox, not code)
The 4GB sandbox OOM-killed `next-server` twice during this issue's dev session
(anon 2.0–2.4GB), once corrupting the Turbopack cache (boot hung at "Starting…").
Recovery: cache cleared (`.next`), server restarted, and the three concurrently
running `dev-watchdog.sh` instances (restart/pkill storms during the OOM episode)
consolidated to the intended singleton.
