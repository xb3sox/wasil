---
id: ISSUE-050
name: "Auth surface — expert product-team review (dialog vs dedicated page) + dedicated /login + panel bug fixes"
labels: [feature, ux, architecture, epic-EP9]
depends_on: [ISSUE-048, ISSUE-049]
milestone: EP9
status: closed
---

# ISSUE-050 — Dedicated /login page + auth panel fixes

## The question

User directive: *"which is better to have it as its [the inline dialog] or as new page.
assign world class expert product team to review and decide the best"* — building on
*"fix this auth component do review and fix all current issues and bugs in it please"*.

## Expert product-team review

Five lenses reviewed the actual implementation (`AuthPanel` inside a Radix `Dialog` on the
landing page; 5 modes: signin / signup / forgot / reset + 2FA challenge; demo persona grid;
deep links `?invite` `?reset` `?verified` auto-opening the dialog).

| Lens | Finding |
| --- | --- |
| **Product (funnel)** | This is not "quick sign-in": signup is a full flow (name + org + industry + password, invite-aware). Every CTA opened sign-in mode — new users had to hunt for the mode toggle. A dedicated URL makes the funnel addressable (`/login?mode=signup`) and gives step-level attribution. |
| **Product design (UX/mobile)** | The code itself documents the dialog's failure mode: *"on phones the demo button + mode toggle were clipped and unreachable"* — patched with a `max-h-[85dvh]` scroll container. A full-page-class form belongs on a full page: native scroll, native keyboard avoidance, back-button dismisses, refresh keeps the flow. |
| **Staff engineering** | `AuthPanel` is a self-contained `max-w-md` card with zero dialog coupling — it drops into a page unchanged. The post-login handoff already exists: bearer token in `localStorage` survives route changes, `AppRoot` on `/` remounts and refetches `me`, `AppShell` boot-restores `?view=`. Migration cost: one route + provider reuse + a redirect shim for legacy email links. Low risk, no server contract change. |
| **Security** | Same posture on either surface; a visible `/login` URL is friendlier to password managers and phishing legibility. Reset/invite tokens remain single-use + expiring; no OAuth in the product → no callback routes needed. |
| **A11y** | The dialog was already good (sr-only title/description, labelled inputs, `role=alert`), but a page removes the whole focus-trap class of bugs and gives native landmarks. One surface = one a11y pattern to maintain. |

### Decision — **dedicated `/login` page, single surface (no hybrid)**

A hybrid (dialog for "quick" sign-in + page for the rest) was considered and rejected:
the demo persona quick-login works identically on the page, and two surfaces for one job
means two code paths, two a11y patterns, and inconsistent UX drift.

### Bonus bug found during review

Landing hero **"Try the agent" opened the auth dialog** instead of the demo widget floating
on the same page — wrong target, redundant (fixed via a new additive `window.WasilWidget`
API in `widget.js`).

## Implemented

| Area | Change |
| --- | --- |
| `src/app/login/page.tsx` **(new)** | Server component: cookie-aware AR/EN metadata, `robots: noindex`, canonical `/login`, reuses the shared provider stack. |
| `src/components/marketing/login-view.tsx` **(new)** | Dedicated auth layout: form card (inline side) + brand/value panel (far side, desktop) from existing dict strings; mobile = single centered column with native scroll; "Back to home" link; signed-in visitors redirect into the app. |
| `src/components/app/app-root.tsx` | Extracted `AppProviders` (query/theme/i18n/direction/close-label) so `/login` feels identical to the app; `AppRoot` composes it. |
| `src/components/app/auth-panel.tsx` | ① `finish()` now resolves with the post-login redirect target; callers `router.replace` into the app (role-aware landing preserved via `applyMe` returning the view). ② `?mode=signup` preselects sign-up (stripped one-shot on mount). ③ **Refresh-resilience:** reset/invite tokens are no longer wiped from the URL on mount — they are cleaned when their flow completes (reset success / signup success), so a mid-form refresh no longer forces the user back to the email. ④ **2FA error targeting:** a wrong authenticator code no longer marks the (correct) password field — it clears + refocuses the code input. |
| `src/components/marketing/landing.tsx` | Dialog removed. `onAuth(intent)` routes to `/login` (`?mode=signup` for start-free CTAs). Legacy deep links (`/?reset|invite|verified=…`) forward to `/login` with params (replace — no back-button trap). |
| `site-header.tsx` / `hero.tsx` / `sections.tsx` | CTA intents: sign-in buttons → default; start-free/pricing/final CTAs → `"signup"`. "Try the agent" opens the widget via `window.WasilWidget.open()` (auth fallback if the widget hasn't booted). |
| `public/widget.js` | Additive namespaced host API: `window.WasilWidget.{open,close,toggle}`. |
| Server deep-link generators → `/login` | `api/auth/verify-email` redirects, `api/auth/forgot-password` email link, `api/team/invite` email link, settings-view copyable invite link. Legacy `/?…` links keep working through the landing shim. |
| `src/lib/i18n/dicts/core.ts` | New key `auth.backToSite` (AR/EN). |

## DoD evidence

- `bunx tsc --noEmit` → **exit 0** · `bun run lint` → **0 errors** (5 pre-existing warnings)
  · `bun run test` → **139 passed + 2 todo (141)** — baseline intact.
- `GET /api/health` → `{"ok":true,"service":"wasil-ai","checks":{"db":"up"}}`.
- agent-browser (fresh sessions, AR-RTL + EN-LTR + 390px mobile):
  - `/login` renders the split layout; brand panel on the correct logical side in both
    directions (`/tmp/login-ar2.png`, `/tmp/login-en.png`).
  - **Mobile 390px:** entire form + all 6 demo personas + password chip reachable with native
    page scroll — the dialog-clipping class of bugs is gone (`/tmp/login-mobile.png`).
  - Golden path: demo owner sign-in from `/login` → app boots at `/` ("مرحبًا عبدالله 👋")
    (`/tmp/login-to-app.png`).
  - "Sign in" CTA → `/login` · "Start free" CTA → signup preselected (name field + sign-up
    heading) · "Try the agent" → `w-panel.open` = true, stays on landing (`window.WasilWidget`).
  - Legacy `/?reset=testtoken123` → forwards to `/login?reset=testtoken123`, reset form shown.
  - Wrong password → `role=alert` "بيانات الدخول غير صحيحة" + `aria-invalid=true` on the
    password field, stays on `/login` (`/tmp/login-error.png`).
  - Signed-in visitor opening `/login` → redirected into the app (verified in session with an
    existing token).

## Notes

- The 2FA-error-targeting fix is defensive (needs a 2FA-enabled account to exercise
  end-to-end in the browser); the code path is a 4-line branch on the existing state.
- `landing.authDialogTitle`/`authDialogDesc` dict keys became unused after the dialog removal
  and were left in place (harmless; candidate for the next dict sweep).
