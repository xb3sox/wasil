# Task 1-c — Secrets encryption at rest + session hardening — Work Record

**Task ID:** 1-c · **Scope:** AES-256-GCM field encryption (`crypto.ts`), totpSecret/WebhookEndpoint.secret/ChannelConnection.verifyToken at-rest encryption, WhatsApp verify handshake → hash lookup, session sliding refresh + sensitive-event invalidation.

## Files changed (1 new + 8 modified)

| File | Change |
|---|---|
| `src/lib/server/crypto.ts` | **NEW.** `encryptField` / `decryptField` / `sha256Field`. AES-256-GCM, key = `scryptSync(AUTH_SECRET, "wasil-field-enc-v1", 32)`, derived lazily + cached. Storage format `"enc1:" + base64(iv[12] ‖ tag[16] ‖ ct)` — version prefix enables future rotation. Dev guard: no `AUTH_SECRET` → encryption disabled (encrypt = identity, decrypt = passthrough, warn-once), so local dev never breaks; prod is enforced by existing `assertProductionConfig()`. `encryptField` is idempotent for already-`enc1:` values (no legit secret can start with that prefix). `decryptField` passes legacy plaintext through unchanged; tampered/truncated ciphertext throws `HttpError(API_ERROR_CODES.INTERNAL, …, 500)` (fail closed). |
| `src/lib/server/auth.ts` | (a) **Sliding refresh** in `getCurrentUser`: when `expiresAt − now < SESSION_MS/2`, `expiresAt += SESSION_MS` (one cheap indexed update; fires at most once per ~15 days per session), best-effort cookie re-set with the new expiry (same token, `fromCookie` only, try/catch so server-component render scope never throws); `readSessionToken()` refactor (private) returns `{ token, fromCookie }` — `getSessionToken()` signature unchanged. (b) **`invalidateOtherSessions(userId, keepSessionHash?)`** → `deleteMany({ userId, tokenHash ≠ keep })`, returns count. (c) **`currentSessionTokenHash()`** helper — SHA-256 of the current request's session token (the auth context did NOT expose it; computed here rather than widening `AuthContext`/`AuthUser`). |
| `src/app/api/auth/login/route.ts` | TOTP verify reads `decryptField(user.totpSecret)` (legacy plaintext passthrough). Truthiness gate `if (user.totpSecret)` unchanged — works for both storage formats. |
| `src/app/api/auth/2fa/route.ts` | enable: stores `totpSecret: encryptField(secret)`; disable: verifies against `decryptField(user.totpSecret)`; setup/enable conflict checks stay truthiness-only. After successful enable AND disable: `invalidateOtherSessions(user.id, await currentSessionTokenHash())` — current device stays signed in, stolen sessions elsewhere die. |
| `src/app/api/auth/password/route.ts` | Inline `deleteMany` replaced with `invalidateOtherSessions(user.id, await currentSessionTokenHash())` (identical semantics, single shared implementation). |
| `src/app/api/webhooks/route.ts` | POST: raw `whsec_…` generated first, stored as `encryptField(rawSecret)`; raw returned exactly once in the 201 response (`secret: rawSecret` — API contract unchanged). GET list: `toWebhookDTO` never exposed secret (verified). PATCH `[id]`: never writes secret (verified — no change needed). |
| `src/lib/server/integrations.ts` | Signing-time decryption in BOTH `deliver()` and `testWebhook()`: `createHmac("sha256", decryptField(endpoint.secret))`. Verified: **no webhookEndpoint query filters by secret** (only `orgId`/`active`/`id`). |
| `src/app/api/channels/whatsapp/route.ts` | Write path (create + update): `verifyToken: encryptField(token)`, `verifyTokenHash: sha256Field(token)`. **Also removed the plaintext token from the `config` JSON** — config is client-visible via `GET /api/channels` → `toChannelDTO`, which would have defeated at-rest encryption. Raw token still returned exactly once in the 201 response (UI ignores it; no `config.verifyToken` reader exists — verified by grep). |
| `src/app/api/webhooks/whatsapp/route.ts` | GET verify handshake: primary lookup `verifyTokenHash = sha256Field(hub.verify_token)` (indexed). **Legacy fallback:** `verifyTokenHash: null, verifyToken: { not: null }` rows → compare `decryptField(row.verifyToken) === incoming` (covers pre-encryption plaintext AND already-`enc1:` rows). **No writes in the webhook path** — backfill happens opportunistically on the connect write path (every reconnect regenerates + stores both encrypted and hashed). POST tenant resolution by `phoneNumberId` kept as-is. |

## Call-site counts

- `encryptField` writes: **4** (2fa enable; webhook create; channel create; channel update)
- `decryptField` reads: **5** (login TOTP; 2fa disable TOTP; `deliver()` HMAC; `testWebhook()` HMAC; webhook legacy-fallback compare)
- `sha256Field`: **3** (channel create; channel update; webhook handshake lookup)
- `invalidateOtherSessions` call sites: **3** (2fa enable, 2fa disable, password change). `reset-password` intentionally untouched — it already deletes ALL sessions (no current session exists in that flow).
- totpSecret full audit (4 files): login (read→decrypt), 2fa (write→encrypt / read→decrypt), demo-login + `getCurrentUser` (truthiness only, format-agnostic — no change), totp.ts (no DB).

## Verification

- `bun run lint`: **0 errors**, 1 pre-existing warning (`@next/next/no-page-custom-font` in `src/app/layout.tsx` — file untouched, not mine).
- `bunx tsc --noEmit`: my files clean EXCEPT 4 `verifyTokenHash` errors (`channels/whatsapp`, `webhooks/whatsapp`) — **expected**: the generated Prisma client predates the schema update; they vanish after the orchestrator's `db push` (which regenerates the client). Same root cause as the pre-existing `stripeCustomerId`/`stripeSubscriptionId` errors in billing files (forbidden to touch).
- AES-GCM algorithm sanity (standalone node:crypto check): roundtrip OK, tamper throws, truncated blob throws, sha256 hex = 64 chars.
- dev.log: `✓ Compiled` post-change; `GET /api/auth/me 200` repeatedly — the new `getCurrentUser` path (sliding refresh incl.) runs clean. **No db push, no dev restart** (per instructions).

## Legacy-compat notes

- **totpSecret**: plaintext rows verify normally (passthrough); row re-encrypted on next enable. Truthiness checks (`twoFactorEnabled`) format-agnostic.
- **WebhookEndpoint.secret**: legacy plaintext rows sign correctly via passthrough; row stays plaintext until recreated (no update path regenerates secrets — acceptable; deletes + recreate re-encrypt).
- **ChannelConnection.verifyToken**: pre-hash rows (`verifyTokenHash = null`) authenticate via decryptField compare in the handshake; reconnecting the channel (write path) re-stores token encrypted + hashed. Rows created from now on write BOTH columns.
- **Encrypt-then-store is deterministic w.r.t. `AUTH_SECRET`**: rotating `AUTH_SECRET` invalidates decryption of existing `enc1:` rows (HttpError INTERNAL → e.g. TOTP login fails closed). Rotation therefore requires a migration/decrypt-reencrypt pass — flagged for ops, out of scope here.
- Dev without `AUTH_SECRET`: everything stores/reads plaintext (warn once). Dev WITH `AUTH_SECRET`: full encryption. Mixing across restarts is handled by passthrough on read + idempotence guard on write.

## Handoff / notes for other tasks

- **Prereq:** `db push` (orchestrator) must land before the channel/webhook runtime paths execute — the client needs `verifyTokenHash` (schema already declares column + `@@index([verifyTokenHash])`).
- Nothing else may persist secrets plaintext: `demo.ts` seeds no webhooks/channels; API keys were already hash-only; widget `sessionTokenHash` already hash-only.
- New helper exports for downstream tasks: `encryptField`, `decryptField`, `sha256Field` (`@/lib/server/crypto`); `invalidateOtherSessions`, `currentSessionTokenHash` (`@/lib/server/auth`).
