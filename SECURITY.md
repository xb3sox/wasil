# Security — Wasil AI (واصل AI)

One security file (ISSUE-132 / ADR D40): **Part I** is the disclosure policy
(GitHub Security-tab surface); **Part II** is the threat model absorbed whole
from `docs/SECURITY_THREAT_MODEL.md` (ISSUE-013 record; §1–§8 numbering
preserved — code comments cite it; original frozen whole in
`docs/archive/SECURITY_THREAT_MODEL.md`).

## Supported versions

| Version | Supported |
|---|---|
| `main` (development) | ✅ |
| tagged releases | ✅ latest tag only |

## Reporting a vulnerability

**Do not open a public issue or PR for a security problem.**

1. **Preferred:** GitHub *Private vulnerability reporting* (Security tab →
   "Report a vulnerability") — enables private discussion and a fix credit.
2. **Alternative:** email the security contact listed in the repository owner's
   profile. (Placeholder — set the real address before going public.)

Please include: affected component / `file:line` if known, reproduction steps,
impact assessment, and any proof-of-concept. Do not test against third-party
production instances.

## Response targets

| Stage | Target |
|---|---|
| Acknowledgement | 72 hours |
| Triage & severity rating | 7 days |
| Fix or mitigation | critical 14d · high 30d · medium/low next cycle |

## Scope

**In:** this repository's application code, API surface (`/api/**`), widget embed
(`public/widget.js`), auth/session handling, webhook endpoints, billing sandbox logic.

**Out of scope** (report via normal channels instead): sandbox/infrastructure
tooling (`.zscripts/`, `scripts/dev-watchdog.sh`), social engineering, volumetric
DoS, automated scanner output without a demonstrated path, demos seeded with fake data.

## Known-issue tracking

Roadmap security work items are pinned in `issues/` (e.g. ISSUE-012 webhook replay,
ISSUE-039 SSRF bypass) — check the tracker before reporting a duplicate.

## Threat model (ISSUE-013)

Issue-scoped security review record (absorbed into this file from
`docs/SECURITY_THREAT_MODEL.md` by ISSUE-132). Every claim cites `file:line`
against the code that shipped with this document; the cited lines are the
evidence, not aspiration. Companion documents: `docs/QUALITY_BASELINE.md` §4
(ISSUE-012 external-payload surface), `docs/DECISIONS.md` (ADRs,
including D30 — bearer-fallback removal). §8 carries the widget embed &
loader policy (ISSUE-025, absorbed by ISSUE-131).

### 1. Trust boundaries

| # | Boundary | Trust assumption | Enforcement |
|---|---|---|---|
| T1 | Browser ↔ dashboard API | Browser is UNTRUSTED. Authorization scope (userId, orgId, role) is resolved server-side only; clients can never select an org by id (`guard.ts:61-81` — orgId from `getActiveOrgId`, membership re-proved per request). CSRF: every guarded mutating route proves same-origin (`http.ts:58-74` — Sec-Fetch-Site first, Origin/host second; wired into `requireAuth`/`requireUser`, `guard.ts:62,98`). Bodies are JSON-only + 1 MB capped during streaming (`http.ts:144-167`). | `guard.ts`, `http.ts` |
| T2 | Widget/chat page ↔ public API | Website visitors are UNTRUSTED and cross-site BY CONTRACT (the widget is embedded on customer sites — the CSRF guard deliberately does not apply, `http.ts:55-57`). Identity = per-conversation 64-hex session token, hash-at-rest, matched on `sessionTokenHash` (ISSUE-012 audit table; out of dashboard-auth scope by design). | `widget/[publicId]/*` |
| T3 | Webhook providers (Stripe, Meta) → API | Payloads are hostile until proven. Raw-byte HMAC signatures verified before parsing; 1 MB cap before buffering; replay tolerance (ISSUE-012). | `billing/webhook/route.ts`, `webhooks/whatsapp/route.ts`, `webhook-replay.ts` |
| T4 | External API consumers → `/api/v1/messages` | Bearer `wasil_` API keys — hashed lookup, org + scope + suspension gate (`integrations.ts`, ISSUE-012). Separate credential family from dashboard sessions; unaffected by D30. | `integrations.ts` |
| T5 | Internal jobs (cron) → API | Timing-safe `CRON_SECRET` compare; 404 on mismatch; disabled in production without a secret. | `cron/retention/route.ts:29-33` |
| T6 | Preview iframe ↔ app | The embedded preview iframe is the SAME ORIGIN as the API: one gateway serves the app and the panel, all client fetches are relative paths (eslint-gated, D26 Gate 2), so iframe cookies are first-party. Consequence for session transport: §4. | gateway + `src/proxy.ts` |

### 2. Session lifecycle

- **Minting:** 32-byte random token (`auth.ts:46-48`); only `SHA-256(token)` is
  stored (`auth.ts:87-89`) — a leaked DB file yields useless hashes. Cookie is
  `httpOnly` with dual-mode flags (§3). Absolute base 30 days (`auth.ts:11`).
- **Expiry:** 30-day sliding window, refreshed only past the half-way mark
  (`auth.ts:217-239`); **90-day absolute cap** measured from `createdAt`,
  immune to sliding, enforced on every read (`auth.ts:17`, `:209-212`). Expired
  sessions are deleted lazily on access + opportunistic sweep on mint
  (`auth.ts:123`).
- **Resolution:** cookie-only after D30 (`auth.ts:155-159`).
- **Revocation helper:** `invalidateOtherSessions(userId, keepSessionHash?)`
  deletes all of a user's session rows except the optional keep-hash
  (`auth.ts:189-193`).

#### Revocation matrix

| Trigger | What is revoked | Enforcing file:line |
|---|---|---|
| Password change (signed-in) | Every OTHER session of the user; current device stays | `api/auth/password/route.ts:40` |
| Password reset (email link) | ALL sessions of the user | `api/auth/reset-password/route.ts:58` |
| 2FA enable | Every OTHER session of the user | `api/auth/2fa/route.ts:67` |
| 2FA disable | Every OTHER session of the user | `api/auth/2fa/route.ts:78` |
| Role DEMOTION (new rank < current, canonical `ROLE_LEVEL` order `guard.ts:8-14`) | ALL sessions of the demoted user (they re-login into the new role); actor's session untouched — self-change is blocked (`team/role/route.ts:41-43`) | `api/team/role/route.ts:61-62` (ISSUE-013 GAP 2) |
| Lateral / promotion role change | Nothing | `api/team/role/route.ts:61-62` (`isDemotion` false → 0) |
| Ownership transfer away from user | Former owner's OTHER sessions; the acting session is kept — recorded rationale: the transfer was performed in that very session and the OWNER→ADMIN downgrade is re-resolved live from the membership row on every guarded request (`guard.ts:67-80`), so killing the actor's browser mid-confirmation adds no security | `api/team/transfer-ownership/route.ts:71-80` (ISSUE-013 GAP 2) |
| Logout | Current session row + cookie | `auth.ts:173-181` via `api/auth/logout` |
| Manual device revoke (`ISSUE-046`) | The selected row; current row goes through `destroySession` | `api/auth/sessions/[id]/route.ts` |
| Absolute cap reached | The row itself, on next read | `auth.ts:209-212` |

Both team-route revocations write audit events with `sessionsRevoked` counts:
`team.role_change` (`team/role/route.ts:63`), `team.ownership_transfer`
(`team/transfer-ownership/route.ts:87`); audit writes never fail the request
(`audit.ts:13-26`).

### 3. Cookie-flag audit (all Set-Cookie sites)

Verified from code; **do not regress** without a new ADR. Dual-mode rule:
HTTPS → `SameSite=None; Secure` (embedded-iframe support), plain HTTP →
`SameSite=Lax` (browsers reject Secure/None over HTTP — the historical login
breaker), `auth.ts:100-116`.

| Cookie | Set site | Flags | Purpose |
|---|---|---|---|
| `wasil_session` | `auth.ts:129-135` (createSession) | `httpOnly` always; dual-mode SameSite/Secure; `Expires` = session expiry; `Path=/` | Dashboard session credential |
| `wasil_session` (re-set) | `auth.ts:229-235` (sliding refresh, cookie mode only) | identical flags | Keeps cookie expiry in sync with the DB slide |
| `wasil_session` / `wasil_org` delete | `auth.ts:179-180` (destroySession) | — | Logout cleanup |
| `wasil_org` | `auth.ts:282-288` (setActiveOrg) | `httpOnly`; dual-mode; `Max-Age=1y`; `Path=/` | Active workspace; value re-validated against membership on every read (`auth.ts:267-275`) |
| `wasil_lang` | client-side `document.cookie`: `src/lib/i18n/index.tsx:122,145`, `src/app/chat/[publicId]/chat-client.tsx:141` | JS-set (NOT httpOnly — not a credential); `Path=/; Max-Age=1y; SameSite=Lax` | UI language for SSR painting (`layout.tsx:57`, `page.tsx:26`) |
| `sidebar_state` | client-side `document.cookie`: `src/components/ui/sidebar.tsx:28-29,107` | JS-set; `Path=/; Max-Age=7d` | UI layout preference only |

No server-side "actions" cookie exists: single-use email action tokens
(VERIFY/RESET) are DB rows with hash-at-rest + TTL (`auth.ts:55-65`), never
cookies. No other `cookies().set` or `document.cookie` writer exists in `src/`
(grep-verified 2026-11-16).

### 4. Bearer-fallback decision record (→ D30)

**Decision: REMOVED.** The server no longer accepts
`Authorization: Bearer <session token>` on any route; the client no longer
persists or sends a token. Full rationale, the XSS argument, the same-origin
gateway iframe story, and the CHIPS residual: `docs/DECISIONS.md` D30.

Summary of the security argument (details in D30):

1. **Before:** every guarded route accepted a bearer session token
   (`auth.ts` pre-D30 :143-157) and the client kept the raw token in
   `localStorage` (`api.ts` pre-D30 :26,49-57,79-83) — a script-readable,
   30-90-day credential whose theft did not touch the cookie and which
   survived browser restarts.
2. **After:** the session travels only in the `httpOnly` cookie — invisible to
   script, so XSS can no longer exfiltrate a persistent credential at all
   (`auth.ts:139-159`; `api.ts:23-41` with one-time `wasil_token` removal
   :35-41 so existing browsers self-heal).
3. **Preview iframes:** served through the same gateway origin as the API
   (T6) with relative-path-only fetches (eslint-enforced), so first-party
   cookies work; verified against the live panel after the change (Issue
   record, Step C evidence).
4. **Residual:** a login/register/demo-login response body still carries the
   raw token once (`login/route.ts:68-79`) for response-shape compatibility —
   a same-origin XSS in the exact login-response window could read it;
   dropping the field needs a coordinated client+server cleanup (follow-up).
   Cross-origin embedding would require cookie partitioning (CHIPS) — a new
   ADR, no speculative code shipped.

Regression pins: `tests/integration/session-management.test.ts` ("cookie-only
auth — bearer fallback removed"): valid token + `Authorization: Bearer` + no
cookie → **401**; the same token as the `wasil_session` cookie → **200**.

### 5. 2FA completeness checklist (GAP 3)

| # | Requirement | Verdict | Evidence |
|---|---|---|---|
| 1 | Enable requires a VERIFIED TOTP code BEFORE the secret is persisted as active | PASS | `api/auth/2fa/route.ts:59-61` verifies the code against the presented secret BEFORE `db.user.update` persist :66; enable also re-auths with the current password :63-65 (anti session-hijack lockout, FN-3) |
| 2 | Disable requires a valid TOTP confirm against the STORED secret | PASS | `api/auth/2fa/route.ts:74-76` verifies `verifyTotp(decryptField(user.totpSecret), code)` before clearing :77; 409-free no-op when never enabled :73 |
| 3 | Secret encrypted at rest | PASS | Stored via `encryptField` (AES-256-GCM "enc1:", `crypto.ts:1-31` header + `2fa/route.ts:66`); decrypted on verify (`2fa/route.ts:74`) and login (`login/route.ts:61`); production enforces `AUTH_SECRET` (`crypto.ts` dev-guard note) |
| 4 | Recovery path exists and is itself protected (no authenticator-lockout) | PASS | Email password reset CLEARS `totpSecret` (FN-1) and revokes all sessions — `reset-password/route.ts:53-58`; the reset flow is protected: 1-hour single-use hashed token in the emailed link only (`forgot-password/route.ts:17`, `auth.ts:55-65`), conditional double-spend-proof consumption (`reset-password/route.ts:45-52`), per-IP 5/15min + per-email 3/h rate limits (`forgot-password/route.ts:27-37`), enumeration-safe responses (`forgot-password/route.ts:14-16,44-47`) |
| 5 | Login enforces the second factor | PASS | `login/route.ts:59-65` — password alone is not a session when TOTP is on; distinct 401 code for the missing-code challenge |
| 6 | Toggle invalidates other sessions | PASS | `2fa/route.ts:67,78` (matrix §2) |

**Fixes required: none** — the audited checklist passed as built. Honest gaps
are listed in §7 (no recovery codes), not in this checklist.

### 6. Public unauthenticated surface

Audited endpoint-by-endpoint in **ISSUE-012** —
`docs/QUALITY_BASELINE.md` §4 (86 route files triaged 2026-11-13; verdict:
zero endpoints mutate state on unverified payloads; table covers Stripe
webhook, WhatsApp webhook, `/api/v1/messages` API keys, widget routes, cron,
and the read-only anonymous endpoints). That section remains the source of
truth for the unauthenticated surface; this threat model intentionally does
not duplicate it.

### 7. Known residuals (explicit, honest)

| Residual | Why it stands | Tracked |
|---|---|---|
| No MFA recovery codes | Lost-device recovery = email password reset (§5 row 4), which requires mailbox access; recovery codes would add an offline second path | Future hardening |
| CSP coverage is ISSUE-009's scope | Nonce-based CSP shipped there (`src/proxy.ts` (renamed from middleware.ts, ISSUE-119)); this model records, does not re-audit | ISSUE-009 |
| Rate limits are ISSUE-010's scope | Login/reset/2FA/transfer limits exist per-route (`ratelimit-async.ts`); a global limit posture review belongs to ISSUE-010 | ISSUE-010 |
| ~~Login response body still carries the raw session token~~ | RESOLVED (D30/ISSUE-115): login/register/demo-login return no token — httpOnly cookie only | Closed |
| Cross-origin embedding (CHIPS) unsupported | Same-origin gateway covers the shipped preview; cross-origin embedders need cookie partitioning — new ADR (§4 residual 4) | Conditional ADR |
| Bearer tokens remain valid for `/api/v1/*` API keys | Separate credential family (T4) with its own hashing/scoping — deliberately out of dashboard-session scope | ISSUE-012 |
| Test-suite cookie shim mirrors (not runs) real Next cookie parsing | `tests/setup/next-context.ts:42-64` seeds the jar from the `cookie` header exactly like production parsing for the hex tokens used; exotic cookie values are not exercised | Acceptable |

### 8. Widget embed & loader policy (ISSUE-025; absorbed from `docs/EMBEDDING.md` by ISSUE-131)

How the widget is embedded, how the loader is cached, and the framing policy
for the app itself. Decision records included.

#### The customer snippet (versioned, cache-busted)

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

#### Framing policy (frame-ancestors)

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

#### postMessage stance

**Zero postMessage channels exist today** (verified: `rg postMessage
public/widget.js src/` → none). The widget communicates exclusively via
fetch to `/api/widget/[publicId]/*`. If a channel is EVER added (host-page
resize events, theming hand-off, etc.):

> Every listener MUST validate `event.origin` against the known deployment
> origin (or the agent's allowlist) before reading `event.data`. An
> unvalidated `postMessage` listener is a cross-origin data channel into the
> widget.

Document the new channel here and in the code comment where it is added.

#### Session recovery UX (D14)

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
