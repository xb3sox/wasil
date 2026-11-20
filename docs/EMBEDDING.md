# Embedding & loader policy (ISSUE-025)

How the widget is embedded, how the loader is cached, and the framing policy
for the app itself. Decision records included.

## The customer snippet (versioned, cache-busted)

```html
<script src="https://your-domain/widget.js?v=1" data-agent="<publicId>" defer></script>
```

- Paste before `</body>`. The `data-agent` attribute carries the agent's
  public id (the widget reads it at boot — contract preserved from the
  unversioned loader; also shown in Channels → copy embed code, which emits
  the same `?v=1` URL).
- **Versioning:** `/widget.js` serves with `Cache-Control: public,
  max-age=31536000, immutable` (next.config.ts headers). The query string is
  part of the browser cache key: bump `?v=` when the loader changes and
  copied snippets fetch fresh bytes; previously pinned URLs keep serving
  their (unchanged by definition) copy. No bundler — `widget.js` has no
  build step (issue constraint).
- **SRI note (honest trade-off):** a `content-security-policy`/`integrity`
  attribute would pin the exact script hash — but it changes on EVERY widget
  release, so a stale snippet would hard-FAIL (refuse to load) instead of
  serving the old copy. For a loader that must keep working between customer
  updates, immutable caching + version pinning is the safer failure mode;
  SRI is deliberately not used. The script itself is same-origin, served
  over the deployment's TLS.

## Framing policy (frame-ancestors)

**Decision: frame-ancestors is OPT-IN via `EMBED_FRAME_ANCESTORS`; default
UNSET (embeddable by design).** Proxy CSP (`src/proxy.ts`, renamed from
middleware.ts in ISSUE-119), `src/lib/csp.ts` — the single CSP writer since
ISSUE-009.

- **Measured correction (2026-11-07):** the initial ISSUE-025 decision
  (`frame-ancestors 'self'` globally) **broke the deployment platform's live
  preview** — the panel embeds the app from a *different* origin, and a
  frame-ancestors allowlist without that origin means a refused frame. The
  pre-existing next.config.ts comment ("intentionally embeddable — preview
  panel") was describing a real, hard platform constraint. We do not control
  the platform panel's origin, so no static allowlist value is correct here.
- Default stays embeddable; environments that can guarantee no cross-origin
  platform embed should set `EMBED_FRAME_ANCESTORS="'self'"` (or `'none'`,
  or an explicit origin list) to close the cross-site framing class.
- **Why not per-workspace origin allowlists (e.g. reusing
  `agent.allowedOrigins`):** the widget embeds via **script-injected DOM**
  (`public/widget.js` creates no iframe), so customer sites never frame our
  pages; an allowlist would guard a surface that doesn't exist. If an
  iframe-based embed mode ever ships, reuse `agent.allowedOrigins` (the
  column and `assertAllowedOrigin` already exist) as the frame-ancestors
  source — per-agent, matching the widget CORS policy.
- **Why CSP and not X-Frame-Options:** XFO `SAMEORIGIN` is behaviorally
  equivalent today but deprecated, can't express per-path/per-origin
  policies, and would add a second header writer next to the CSP. One
  header, one enforcement point (the proxy, `src/proxy.ts`).

## postMessage stance

**Zero postMessage channels exist today** (verified: `rg postMessage
public/widget.js src/` → none). The widget communicates exclusively via
fetch to `/api/widget/[publicId]/*`. If a channel is EVER added (host-page
resize events, theming hand-off, etc.):

> Every listener MUST validate `event.origin` against the known deployment
> origin (or the agent's allowlist) before reading `event.data`. An
> unvalidated `postMessage` listener is a cross-origin data channel into the
> widget.

Document the new channel here and in the code comment where it is added.

## Session recovery UX (D14)

Capability pairs are hash-at-rest (D14) — the server can never re-issue a
lost token without the echo proof. Recovery is client-side and now visible:

- Server behavior (unchanged): "no provable resume → fresh thread with a
  fresh capability" (`session/route.ts`).
- Chat page (`/chat/<publicId>`): when the issued pair differs from the
  saved one, a localized note bubble is shown — «بدأنا محادثة جديدة — تعذر
  استعادة المحادثة السابقة…» / "Started a new conversation — we couldn't
  restore the previous one…". No loop (the fresh pair is persisted
  immediately), visitor id preserved.
- Widget (`widget.js`): same detection (`conversationId` changed) — stale
  local history is cleared and the localized note renders before the fresh
  greeting.
