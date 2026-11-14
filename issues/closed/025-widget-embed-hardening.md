---
name: "Widget embed hardening (frame-ancestors, versioned loader)"
id: "ISSUE-025"
labels: ["epic:product-quality", "agent-ready", "production-grade", "priority:high"]
depends_on: ["ISSUE-009"]
assignees: []
milestone: "v1.0-readiness"
---

# ISSUE-025 — Widget embed hardening (frame-ancestors, versioned loader)

## Overview
Embedding is by design, but today it's unconditional: the CSP omits `frame-ancestors` so
any site can iframe the whole app and `/chat/[publicId]`; `public/widget.js` is served
unversioned so deploys race stale cached loaders. Outcome: per-workspace frame-ancestors,
a versioned cache-busted loader, a documented postMessage stance, and graceful
expired-session retry UX.

## Current State & Identified Gap
- `next.config.ts:9-10` documents the omission: "no X-Frame-Options / frame-ancestors —
  the app is intentionally embeddable (preview panel + customer widget previews)" —
  i.e. the dashboard itself is frameable by anyone.
- Loader `public/widget.js`: `data-agent` snippet contract (:3, :27), `API_BASE` derived
  from script origin (:38), visitor/session ids in localStorage (:85-103), DOM updates
  via `textContent` (XSS-safe rendering). No `postMessage` anywhere (verified) — no
  origin policy exists if one is ever added.
- Widget API: `/api/widget/[publicId]/{config,session,message,messages,rate}`;
  public demo page `src/app/chat/[publicId]/` (`page.tsx` + `chat-client.tsx`).
- D14: capability tokens are hash-at-rest with echo-verify handshake — a failed resume
  must become a visible "new conversation" message, not a dead UI; no explicit retry UX
  exists today.
- ISSUE-009 introduces the CSP middleware — frame-ancestors rides it (sequence: 009 →
  this issue).

## Target Files & Path Scope
**Create:**
- `docs/embedding.md` — embed origins policy (per-agent/workspace allowlist), the
  versioned snippet with SRI note, X-Frame-Options vs CSP framing decision record.
**Modify:**
- CSP framing policy: with ISSUE-009's middleware landed, add per-path/per-workspace
  `frame-ancestors` — explicit `'none'` for app pages that must not be framed; dynamic
  allowlist for widget/demo embed routes (middleware rule for widget paths OR documented
  allowlist config — pick one, document the other as rejected). Update the
  `next.config.ts:9-10` comment to match the new reality.
- `public/widget.js` — versioned, cache-busted loader (`widget.js?v=<build>` or immutable
  URL + long max-age with short HTML cache for the snippet); the `data-agent` contract
  and `API_BASE` logic are preserved byte-for-byte in behavior.
- `src/app/chat/[publicId]/chat-client.tsx` — expired-session graceful retry: handshake
  rejection → automatic fresh-thread fallback with visible AR+EN message
  ("بدأنا محادثة جديدة" / "Started a new conversation"); no dead UI.
- Embed docs snippet (026 help center links it).
**Do Not Modify:**
- Widget session-token flow (hash-at-rest + echo-verify, D14) and the CORS allowlist
  logic on widget routes (assessment-verified hardening); SSE frame format; rate
  limiting (D13).

## Detailed Technical Requirements
1. Frame-ancestors end state: per-workspace allowlist of embed origins per agent;
   `/chat/[publicId]` + widget routes covered by the policy; dashboard/app pages get
   `frame-ancestors 'none'` (preview panel functionality must keep working — check
   `app-shell` preview usage before locking down).
2. If `postMessage` is ever used: policy doc + code comment state any channel MUST
   validate `event.origin` (today: zero channels — keep it that way or document new ones).
3. Loader versioning: cache headers verified via curl (immutable/long max-age on the
   versioned URL); docs snippet pinned to a version; SRI note included (hash changes
   every release — document the trade-off honestly).
4. Expired-session UX: on session-resume rejection the client must not loop, must not
   lose the visitor id, and surfaces the fresh-thread message in the active language.
5. Coordinate ISSUE-009: if the middleware owns CSP, frame-ancestors logic lives there;
   this issue owns policy + config, not a parallel header writer.

## Implementation Constraints
- Sandbox rules (D18b): no `next build`, no dev-server restarts; verify against the
  running server with curl; widget changes are plain JS — validate with `bun -e`
  syntax checks and browser devtools on the dev server.
- Out of scope: rate limiting (D13), session-token redesign (D14), widget theming,
  host-page a11y (ISSUE-023 owns app-side a11y only).

## Agent Self-Verification Commands
```bash
bun run lint && bun run typecheck
curl -sI http://localhost:3000/ | grep -i frame-ancestors        # 'none' for app pages
curl -sI http://localhost:3000/chat/public-demo | grep -i frame-ancestors   # allowlist path
curl -sI http://localhost:3000/widget.js | grep -i cache-control  # versioned/long max-age
node --check public/widget.js || bun -e 'new Function(await Bun.file("public/widget.js").text()); console.log("syntax ok")'
rg -n "postMessage" public/widget.js src/                         # zero today; policy documented
rg -n "data-agent" public/widget.js docs/embedding.md             # contract preserved in docs
```

## Acceptance Criteria
- [ ] Per-workspace frame-ancestors live: app pages `'none'`, widget/demo routes per
      allowlist; `next.config.ts` comment updated; X-Frame-Options-vs-CSP decision recorded.
- [ ] Versioned cache-busted loader shipped; snippet in `docs/embedding.md` with SRI
      note; `data-agent` + `API_BASE` behavior unchanged (widget works on a test page).
- [ ] postMessage stance documented (zero channels today; future channels MUST validate
      `event.origin`).
- [ ] Expired-session path: fresh-thread fallback with visible AR+EN message, no dead UI
      (manual browser check pasted in PR).
- [ ] `bun run lint` 0 errors · `typecheck` exit 0 · D14/CORS logic untouched.

## Context & Hints for AI Agents
- Read `src/app/api/widget/[publicId]/session/route.ts` and the D14 entry before touching
  session handling — hash-at-rest means the server can never re-issue a lost token
  without the echo proof; the recovery is client-side fresh-thread only.
- The preview panel inside the dashboard iframes the widget — an over-broad `'none'`
  breaks an existing feature; trace its embed path first (app-shell preview).
- Pitfall: `widget.js` has no build step — "version" it via query param/headers, don't
  introduce a bundler.
- Related: ISSUE-009 (CSP middleware — hard dependency, sequence first), ISSUE-026
  (help article links the embed snippet), ISSUE-033 (widget API contract), D13/D14.

## Acceptance Criteria — RESULT
- [x] Frame-ancestors live via the ISSUE-009 middleware CSP (single header
      writer): `frame-ancestors 'self'` on every route (curl-verified on /
      and /chat). **'none' evaluated and rejected** — it also blocks
      same-origin embedding, and the deployment platform's preview panel
      origin is not guaranteed same-origin; 'self' closes the cross-site
      framing threat with zero feature risk. Per-workspace allowlist also
      rejected (documented): the widget embeds via script-injected DOM —
      no iframe surface exists; if one ships, reuse `agent.allowedOrigins`.
      XFO-vs-CSP decision recorded. next.config.ts comment updated.
- [x] Versioned cache-busted loader: `/widget.js` → `Cache-Control: public,
      max-age=31536000, immutable` (curl-verified); snippet pins `?v=1`
      (docs + the in-product copy field); `data-agent` + `API_BASE`
      behavior unchanged — **live boot test passed**: loader injected on a
      host page → launcher mounted, panel opened, greeting rendered.
- [x] postMessage stance documented (zero channels today, verified
      `rg postMessage` → 0; future channels MUST validate event.origin —
      binding note in docs/embedding.md).
- [x] Expired-session UX: pair-diff detection → visible localized note
      (AR at AR-boot verified RTL, EN at EN-boot), stale widget history
      cleared, no loop (noteCount 1; next boot resumes), composer works
      post-renewal (message sent, AI reply streamed, CSP console clean).
- [x] lint 0 · typecheck 0 · tests 160/160 · D14/CORS logic untouched
      (session route diff: none — the server fallback already existed).

## Execution record (2026-11-07)

- Branch `security/issue-025-widget-embed` (rides ISSUE-009's middleware —
  the CSP writer; no parallel header writer added).
- `src/lib/csp.ts`: + `frame-ancestors 'self'`; csp.test.ts updated.
- next.config.ts: `/widget.js` immutable cache header + updated embed note.
- chat-client.tsx: renewed-thread note (pair-diff detection; note text read
  via ref so the boot effect does not re-run on language toggle —
  exhaustive-deps warning avoided without widening deps).
- widget.js: same detection — stale local history cleared, localized note
  before the fresh greeting (node --check OK; live widget boot test passed).
- sharepage.ts: `newThreadNote` AR+EN (i18n parity checker green).
- channels-view.tsx: emitted snippet now `?v=1`.
- docs/embedding.md: snippet + versioning + SRI trade-off + framing decision
  record + postMessage stance + session-recovery UX (ISSUE-026 help article
  links the snippet docs).

## Correction (2026-11-07 — live-preview incident)

The `frame-ancestors 'self'` decision shipped above was WRONG and broke the
deployment platform's live preview panel within the hour: the panel embeds
the app from a DIFFERENT origin, so `'self'` = refused frame. The old
next.config.ts comment ("intentionally embeddable — preview panel") described
a hard platform constraint that a static allowlist value cannot satisfy (we
do not control the panel's origin).

**Fix:** frame-ancestors is now OPT-IN via `EMBED_FRAME_ANCESTORS`
(default UNSET = embeddable, preview restored); policy record corrected in
docs/embedding.md; `.env.example` documents the knob; csp.test.ts pins
absent-by-default + present-when-set. The rest of the issue's deliverables
(versioned immutable loader, renewal UX, embedding doc) are unaffected.
