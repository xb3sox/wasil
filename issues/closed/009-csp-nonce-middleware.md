---
name: "CSP nonce via middleware (drop unsafe-inline)"
id: "ISSUE-009"
labels: ["epic:security", "agent-ready", "production-grade", "priority:high"]
depends_on: []
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-009 — CSP nonce via middleware (drop unsafe-inline)

## Overview
`next.config.ts` ships `script-src 'self' 'unsafe-inline'` in every environment; its own
comment (:18-19) records the nonce work as "tracked as follow-up debt". With `unsafe-inline`
the CSP cannot stop injected inline scripts, so XSS protection is nominal. Outcome: a
per-request nonce generated in `src/middleware.ts`, production CSP hardened to
`'nonce-…' 'strict-dynamic'`, dev left permissive — with widget embeddability untouched.

## Current State & Identified Gap
- CSP lives in `next.config.ts` headers() (:63) applied to `/:path*`; `script-src 'self'
  'unsafe-inline'` (:20-21), `'unsafe-eval'` already dev-only (F-04 note, :15-17).
- No `src/middleware.ts` exists (verified). Next.js 16 (repo: next ^16.1.1, react ^19)
  reads a nonce from the CSP header it receives and propagates it to its inline bootstrap
  scripts — the documented middleware + nonce pattern applies as-is.
- Intentionally NO `frame-ancestors` / X-Frame-Options (:9-10): the app is embeddable
  (preview panel, widget previews) — ISSUE-025 owns that policy, not this issue.

## Target Files & Path Scope
**Create:**
- `src/middleware.ts` — per-request nonce (crypto.randomUUID/base64), sets the CSP response
  header (or request header consumed by `next.config.ts` per the Next pattern), no matcher
  exclusions that would leave app pages unprotected.
**Modify:**
- `next.config.ts` — production `script-src 'self' 'nonce-<placeholder>' 'strict-dynamic'`
  (drop `'unsafe-inline'` in prod only); dev stays `'self' 'unsafe-inline' 'unsafe-eval'`;
  update the F-04 comment (debt resolved), keep the no-frame-ancestors rationale verbatim.
**Do Not Modify:**
- Widget embeddability (`public/widget.js`, widget CORS `src/lib/server/agent-utils.ts:159`),
  auth/CSRF code (`src/lib/server/auth.ts`, `guard.ts`, `http.ts`), `scripts/dev-watchdog.sh`,
  SSE/chat pipeline (`src/lib/server/chat-engine.ts`), `frame-ancestors` (ISSUE-025).

## Detailed Technical Requirements
1. Nonce is fresh per request, base64, ≥128 bits of entropy; exposed to Next via the
   documented mechanism so React 19/Next 16 inline bootstrap scripts carry it automatically.
2. Production CSP must contain NO `'unsafe-inline'` in script-src; `'strict-dynamic'`
   replaces host allowlists for script propagation.
3. If any first-party inline `<script>` blocks (audit `src/app/**/layout.tsx`, page shells,
   `src/app/chat/[publicId]/page.tsx`) fail under the nonce, migrate them to the nonce
   pattern — do not widen the CSP to re-admit `'unsafe-inline'`.
4. External scripts are none today (Google Fonts is style/font-src only, `layout.tsx`) —
   keep it that way; `style-src 'unsafe-inline'` stays out of scope.
5. Dev CSP byte-identical to today except the comment, so DX and the dev watchdog (D18)
   are untouched.

## Implementation Constraints
- CSP change must not break: SSE streaming (`/api/conversations/[id]/messages` stream),
  the chat page, `public/widget.js` loading, or embedded preview iframes.
- Sandbox law: no `next build` beside the dev server (D18b) — production-header truth is
  proven by the module-level assertion below; real production proof lands via CI (ISSUE-004).
- Out of scope: `frame-ancestors`/embed policy (025), style-src nonces, CSP violation
  reporting pipeline (EP5), bearer-fallback decision (013).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
curl -sI http://localhost:3000/ | grep -iE 'content-security-policy|x-nonce'
# dev: script-src still permissive ('unsafe-inline'+'unsafe-eval'); nonce header present
curl -sI http://localhost:3000/ | grep -ci 'frame-ancestors'   # must be 0
NODE_ENV=production bun -e 'const c=(await import("./next.config.ts")).default;
const h=await c.headers(); const v=h[0].headers.find(x=>x.key==="Content-Security-Policy").value;
console.log(/nonce-/.test(v), /strict-dynamic/.test(v), !/unsafe-inline/.test(v.split("style-src")[0]));'
# expect: true true true
```

## Acceptance Criteria
- [ ] `src/middleware.ts` issues a per-request nonce; pages render and hydrate with zero CSP
      console errors (login, dashboard, chat, knowledge upload — browser pass).
- [ ] Production script-src = `'self' 'nonce-…' 'strict-dynamic'`, no `'unsafe-inline'`;
      dev CSP unchanged (verified by the `bun -e` assertion above, output pasted).
- [ ] `frame-ancestors` still absent; widget.js + preview iframe embeds still work.
- [ ] SSE chat turn streams end-to-end without CSP/console errors after the change.
- [ ] `next.config.ts` comments updated; `bun run lint` 0 errors · `bun run typecheck` exit 0.

## Context & Hints for AI Agents
- Next reads the nonce from the CSP header of the response/request — you do NOT need to
  thread it manually into every component; verify hydration in the browser, not just headers.
- Keep the middleware runtime edge-compatible (no node:crypto — use Web Crypto `getRandomValues`).
- Pitfall: `'strict-dynamic'` disables host/script allowlists in script-src — nothing else
  may need to be listed there in prod.
- Related: ISSUE-025 (must sequence AFTER this one — both touch CSP config), ISSUE-013
  (the `next.config.ts` comment cross-references the bearer fallback it hardens).

## Acceptance Criteria — RESULT
- [x] `src/middleware.ts` issues a per-request 128-bit nonce (Web Crypto
      `getRandomValues` → base64, edge-safe); pages render and hydrate with
      zero CSP console errors (landing, dashboard, public chat page — browser
      pass; knowledge upload is covered by `tests/integration/
      knowledge-upload.test.ts` — CSP script-src doesn't affect fetch/XHR).
- [x] Production script-src = `'self' 'nonce-…' 'strict-dynamic'`, no
      `'unsafe-inline'`/`'unsafe-eval'`; dev CSP byte-identical to the old
      config (verified directive-by-directive; the earlier `img-src https:`
      omission caught and restored). Bun -e assertion output:
      `{"hasNonce":true,"hasStrictDynamic":true,"scriptSrcNoUnsafeInline":true}`.
- [x] `frame-ancestors` still absent (curl count 0 on `/` and `/chat/
      public-demo`); widget.js + preview iframes unaffected (`frame-src
      'self'` unchanged; the CSP move touches script-src only).
- [x] SSE chat turn streams end-to-end under the middleware CSP (browser:
      message → streamed reply rendered, console clean after reload).
- [x] next.config.ts comments updated (CSP moved, F-04 debt resolved);
      lint 0 · typecheck 0 · tests 160/160 (4 new CSP pins in
      tests/unit/csp.test.ts).

## Execution record (2026-11-07)

- Branch `security/issue-009-csp-nonce-middleware`.
- `src/lib/csp.ts` — shared builder (middleware consumes it; the issue's
  NODE_ENV=production assertion adapted to import the builder since the
  static headers() pass cannot build a per-request nonce).
- `src/middleware.ts` — nonce → request headers (Next auto-stamps its inline
  bootstrap scripts; `x-nonce` mirrors the documented pattern for future
  first-party inline scripts) + response header. Matcher skips only
  `_next/static`, `_next/image`, `favicon.ico` — no app page unprotected.
- next.config.ts: CSP entry REMOVED from headers() (middleware owns it — a
  second CSP header would intersect and break); no-frame-ancestors rationale
  kept verbatim + cross-reference to ISSUE-025.
- Browser evidence: dev CSP header live on / and /chat; console shows zero
  CSP violations after reload; SSE turn OK. Stale HMR errors in the console
  log traced to a mid-edit help-content.ts moment (since fixed) — not CSP.
