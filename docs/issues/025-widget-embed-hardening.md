# 025 — Widget embed hardening (frame-ancestors, versioned loader)

| | |
|---|---|
| **Epic** | EP6 — Product quality |
| **Labels** | `security` `hardening` |
| **Priority** | P1 |
| **Estimate** | M |
| **Depends on** | — |

## Problem
Embedding is by design: the CSP omits `frame-ancestors` (`next.config.ts` comment) so any
site can iframe the app and `/chat/[publicId]` — including pages that should never be
framed. `public/widget.js` is served unversioned, so deploys race stale cached loaders.
There is no postMessage policy, and expired widget sessions (D14 handshake) fall into a
fresh thread with no explicit retry UX.

## Context
- Loader: `public/widget.js` (data-agent snippet, generation tokens, `API_BASE` = script origin)
- Routes: `/api/widget/[publicId]/{config,session,message,rate}`; public demo `/chat/[publicId]`
- D14: capability tokens are hash-at-rest — never re-issued without proof; a failed resume
  must become a visible "new conversation" message, not a dead UI
- 009 introduces the middleware CSP pass — frame-ancestors can ride it or use dynamic
  route headers; per-workspace allowlist is the end state

## Acceptance criteria
- [ ] Per-workspace frame-ancestors strategy shipped: documented allowlist of embed origins per agent/workspace (or dynamic CSP), explicit `frame-ancestors 'none'` for app pages that must not be framed; `next.config.ts` comment updated to match reality
- [ ] `/chat/[publicId]` and widget routes covered by the policy; X-Frame-Options vs CSP framing decision documented
- [ ] Versioned, cache-busted embed loader: `widget.js?v=<build>` or immutable URL with long cache + short HTML-cache for the snippet; docs snippet pinned to the version
- [ ] postMessage audit: confirmed zero postMessage channels exist today; doc + code comment state any future channel MUST validate `event.origin`
- [ ] Expired-session graceful retry: handshake rejection → automatic fresh-thread fallback with visible AR+EN message ("بدأنا محادثة جديدة" / "Started a new conversation") — no dead UI
- [ ] Embed docs snippet published (026 help center can link it) with an SRI note for the versioned loader

## Out of scope
- Rate limiting (D13), session-token redesign (D14), widget theming, host-page a11y

## Verification
- `bun run lint && bun run typecheck`
- `curl -sI localhost:3000/chat/public-demo | grep -i frame-ancestors` shows the new policy; a forbidden page shows `'none'`
- Cache check: `curl -sI localhost:3000/widget.js` shows versioned URL behavior (immutable/long max-age)
- Expire a session token client-side → widget recovers into a fresh thread with the visible message

## References
- `public/widget.js`, `next.config.ts` (CSP), `src/app/api/widget/[publicId]/*`, `src/app/chat/[publicId]/`
- DECISIONS D14/D17, issue 009 (CSP middleware), issue 026 (docs snippet)
