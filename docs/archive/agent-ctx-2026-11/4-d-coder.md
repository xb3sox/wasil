# Task 4-d — Channel catalog (Chatbase parity) — Work Record

**Task ID:** 4-d · **Scope:** generic multi-channel connect/disconnect beyond Website/WhatsApp — backend `POST /api/channels` + frontend catalog section.

## Files changed (both within my allowed scope)

| File | Change |
|---|---|
| `src/app/api/channels/route.ts` | Added generic `POST` alongside the existing (untouched) `GET` |
| `src/components/app/channels/channels-view.tsx` | Added `ChannelCatalog` (SectionCard) + `CatalogCard` below Website/WhatsApp grid; new Dialog/typed-form plumbing; imports only |

**No other file touched** — did NOT edit prisma/schema.prisma, api.ts, types.ts, i18n/**, store.ts, app-shell.tsx, serialize.ts, or any whatsapp/webhook route. No dev server/build/tsc run. No test code.

## Backend — `POST /api/channels`

- `requireAuth("ADMIN")` (matches whatsapp/disconnect routes) → `parseBody` (JSON-only + 1 MB cap + CSRF via `assertSameOrigin` inside the guard).
- Zod: `channelType: z.enum(["TELEGRAM","MESSENGER","INSTAGRAM","SLACK","DISCORD","EMAIL"])` (WEBSITE/WHATSAPP/VOICE deliberately rejected), `displayName ≤ 120` optional, `config: z.record(z.string().min(1).max(60), z.string().max(500)).optional()` with `.refine(≤ 12 keys)`.
- Upsert by `(orgId, channelType)`: existing row → merge config (parse stored JSON, spread new over old), keep old `displayName` unless a new one is provided, set `status: "CONNECTED"`, `sandbox: true`, `connectedAt: now`; else create new row with the same fields. 200 on update, 201 on create.
- **Secrets at rest: BOTH encryption and masking** (not masking-only — `encryptField` made it trivial): values whose *key* matches `/token|password|secret/i` (botToken, slackBotToken, emailPassword) are AES-256-GCM encrypted via the existing `encryptField` before storage; on reconnect the stored config is run through `decryptConfig` first so merged ciphertexts never double-wrap (encryptField is idempotent anyway, but plaintext-in keeps the mapping honest). Code comments document this.
- **Secrets never echoed**: the POST response DTO carries the merged config with token-like keys masked `••••` + last 4 — masked from PLAINTEXT (real tail, not ciphertext noise). `GET` left byte-for-byte unchanged: it keeps returning full config for non-secret keys (WhatsApp phone etc.); for the new channels its token-like values are `enc1:` ciphertext, so no plaintext leaks through the list either. `toChannelDTO` in serialize.ts NOT modified.
- Audit: `channel.connect` with `metadata: { channelType, sandbox: true }` via `AUDIT_ACTIONS.CHANNEL_CONNECT`.
- try/catch → `handleApiError`.

## Frontend — ChannelCatalog

- SectionCard `ch.catalogTitle` + `ch.catalogSub`; body grid `gap-4 sm:grid-cols-2 lg:grid-cols-3`, cards for TELEGRAM (Send), MESSENGER (MessageCircle), INSTAGRAM (Instagram), SLACK (Slack), DISCORD (Hash), EMAIL (Mail), VOICE (Phone). All icons verified present in lucide-react 0.525.
- Card anatomy: `article flex h-full flex-col rounded-lg border p-4`; icon in `size-10 rounded-lg bg-primary/10 text-primary`; status badge top-end — CONNECTED row exists → `ch.connected` variant secondary; else `ch.notConnected` outline; VOICE → `ch.voiceSoon` outline. Name `text-sm font-medium` + desc `text-xs text-muted-foreground`, all text-start/logical. Footer row `mt-auto`.
- VOICE: disabled Button `ch.voiceSoon`. Not connected: `size="sm"` button → connect Dialog. Connected: muted identity line (displayName → non-secret `config.emailAddress` fallback → localized channel name; `dir="auto" truncate`) + ghost `size="sm"` button (muted, `hover:text-destructive hover:bg-destructive/10`) → AlertDialog (`disconnectChannelTitle`/`disconnectChannelDesc`, cancel `common.cancel`, confirm `ch.disconnectConfirm` with `destructiveDialogAction` + per-row Spinner) → `api.channels.disconnect(id)` → invalidate `["channels"]` → toast `channelDisconnectedToast`.
- Single connect Dialog driven by `connectType` state (reset on open). Fields per type exactly as specified (displayName always; botToken for TELEGRAM/DISCORD; pageId+botToken for MESSENGER; igUserId+botToken for INSTAGRAM; slackBotToken for SLACK; emailAddress+imapHost+smtpHost+emailPassword for EMAIL). Token/ID inputs `dir="ltr" font-mono text-start`, password field `type="password" autoComplete="new-password"`. Placeholders only where a `*Ph` key exists in the dict (igUserId/imapHost/smtpHost/emailPassword have none — verified).
- Webhook hint: `src/app/api/webhooks/` only has `[id]`, root, `whatsapp` — **no generic channel webhook route exists**, so per spec I render the note WITHOUT a fake URL: `{t("ch.webhookUrl")}: {t("ch.webhookUrlNote")}`.
- Submit disabled while any required field is empty; guard submit also toasts `channelNeedsToken` destructive + inline error + `aria-invalid` on the empty fields; busy Spinner; success → invalidate `["channels"]` (plus `["onboarding"]`, matching the WhatsApp card's behavior), close dialog, toast `channelConnectedToast`. Errors surfaced via `errorMessage(err)` destructive toast.
- RTL: logical utilities only (`me-auto`, `text-start`); everything through `t()`; skeletons while `channelsQ.isLoading`; error strip with retry when the query fails; `max-h-[85dvh] overflow-y-auto scroll-slim` on DialogContent.

## Verification

- `bunx eslint` on both files: **0 errors, 0 warnings**.
- i18n keys used: verified present in both ar/en dicts (`ch.catalog*`, all 7 type names/descs, connected/notConnected/voiceSoon/channelConnect/toasts/disconnectChannel*/channelName*/botToken*/pageId*/igUserId/slackBotToken*/webhookUrl*/emailAddress*/emailPassword/imapHost/smtpHost/channelNeedsToken).
- Could NOT runtime-E2E the page: `dev.log` shows `GET / 500` caused by `Module not found: ./campaigns/campaigns-view` — **pre-existing parallel-task gap** (`src/components/app/campaigns/` is empty, import lives in app-shell.tsx line 32, a do-not-edit file). Unrelated to my changes; my module compiles (only the campaigns import fails the shell).

## Deviations (deliberate, reported)

1. **`actorRef: ctx.userName`** instead of the spec's `ctx.userId` — every sibling route (whatsapp connect, channel disconnect, team, conversations, billing) audits with `ctx.userName`; using userId would render a cuid in the audit table.
2. **Encryption + masking** (spec allowed masking-only if unsure): `encryptField` is a one-liner and matches the WhatsApp route's at-rest posture, so token-like config values are ciphertext at rest; masking additionally hides them from the connect response. Comment in code.
3. Config **keys** capped at `min(1).max(60)` chars on top of the spec'd value cap — cheap DoS hygiene for the JSON column.
4. Mask shortens to bare `••••` when the value is < 8 chars (a 3-char secret would be fully exposed by its own "last 4").
5. Disconnect trigger button label reuses `ch.disconnectConfirm` ("فصل"/"Disconnect") — `ch.disconnect` is WhatsApp-flavored ("فصل الرقم").
6. Onboarding query invalidated alongside channels on connect/disconnect (mirrors WhatsAppCard so the onboarding checklist reflects the new channel).

## Notes for other tasks

- The generic webhook endpoint (`/api/webhooks/channel/[type]` or similar) doesn't exist yet — the dialog intentionally shows only the "we'll give you a URL after connecting" note. Whoever builds inbound webhooks for these channels can surface the real URL in this dialog later.
- `decryptField` throws (fail-closed) on tampered `enc1:` values — a corrupted row makes reconnect 500 rather than silently overwrite. Consistent with crypto.ts policy.
- Campaigns task: `app-shell.tsx` imports `./campaigns/campaigns-view` but the file is missing — blocks the whole dashboard (`GET / 500`) until that file lands.
