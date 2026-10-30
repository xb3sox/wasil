# Wasil AI — واصل AI — PROGRESS.md

## Current phase
**Phase 11 (CODE REVIEW + auth hardening) — complete, browser-verified.**

## Code review round (latest session) — issues found & fixed
1. **Login broken in embedded/iframe contexts (root cause)** — the preview panel embeds the app cross-site; browsers drop `SameSite=Lax` cookies there, so login succeeded server-side but the session never stuck (log showed repeated demo-login → /me → no dashboard calls). Fix: **dual-mode sessions** — server accepts `Authorization: Bearer <token>` (issued at login/register/demo-login, kept in localStorage) in addition to the httpOnly cookie (`src/lib/server/auth.ts#getSessionToken`); all 55+ API routes inherit it via `requireAuth/requireUser`. Cookie upgraded to `SameSite=None; Secure`. Verified: `/me` + authed APIs work with bearer only, sessions survive cookie wipe + reload.
2. **New signups could never create their first org** — `POST /api/org` used `requireAuth`, which 403s exactly when the user has no membership yet. Fixed to `requireUser`; UI path register → CreateOrgPanel → dashboard verified E2E.
3. **Widget zombie/race** — async `widget.js` could execute after landing unmount (launcher leaked onto dashboard), and `__wasilWidgetLoaded` blocked re-init on SPA return to landing. Fixed with disposed-guarded sweep + flag reset in `PublicDemoWidget`.
4. **`clientIp` spoofing** — took the first (client-controlled) XFF entry; now prefers gateway-set `X-Real-IP`, else last XFF hop. Rate limits can no longer be bypassed/attribute-polluted.
5. **demo-login rate-limit response** was `{error}` (didn't match the `{code,message}` error contract) → now proper `HttpError` shape; demo limit raised 6→12/10min.
6. **Dead/confused code**: `getEntitlements` period-start expression, redundant handling-mode ternary in conversation reply, sign-in password field had `minLength=8` (could block legacy passwords) → all fixed.
7. Logout now also clears bearer token + stored org id and resets nav state.

## What exists now
A complete, working Arabic-first AI-agent SaaS platform (Wasil AI / واصل AI) at repo root:

- **Marketing landing** (`src/components/marketing/`) — Arabic/English, RTL, animated hero chat, pricing in SAR, legal drafts.
- **Auth & tenancy** — register/login/demo-login/logout, multi-org membership, roles (OWNER/ADMIN/AGENT_MANAGER/SUPPORT_AGENT/VIEWER), invites.
- **Dashboard** (`src/components/app/`) — overview + onboarding checklist, agents (wizard/detail 7 tabs/playground), knowledge manager, shared inbox with handoff, leads, appointments, analytics, channels (widget + WhatsApp sandbox), billing (SAR plans + usage ledger), settings (team/data/audit).
- **Backend** (`src/app/api/**`, ~55 routes) — tenant-scoped, zod-validated, audited, rate-limited; SSE streaming chat engine shared by playground/widget/WhatsApp; entitlements + usage metering.
- **Widget** (`public/widget.js`) — embeddable vanilla-JS chat widget; live demo wired on the landing page via the `public-demo` agent.
- **Database** (`prisma/schema.prisma`, 16 models) — pushed to `db/custom.db`.
- **Docs** — TASKS.md, DECISIONS.md, this file.

## Verification results (actual commands)
| Check | Command | Result |
|---|---|---|
| Types | `bunx tsc --noEmit` | 0 errors (project code; vendored `examples/`, `skills/` untouched) |
| Lint | `bun run lint` | 0 errors, 1 benign warning (font link in App Router layout) |
| Server | `bun run dev` (port 3000) | Running, `dev.log` clean of errors |
| API E2E | curl suite | auth/me/agents/conversations/leads/appointments/analytics/usage/billing/channels/audit — all pass, tenant-scoped |
| Streaming | curl SSE | Arabic deltas char-perfect; citations attached; directives scrubbed |
| AI grounding | widget/playground turns | Prices match knowledge verbatim (450/120/890 SAR); EN→EN; lead captured from chat |
| Browser E2E | agent-browser | landing → demo login → onboarding 6/6 → inbox takeover + human reply → agent playground → analytics → channels → mobile 390px (no overflow) → sign-out |

## Try it
1. Preview panel (right side) → landing page. Chat with "سالم" via the floating widget (real AI).
2. "تسجيل الدخول" → "دخول تجريبي" → full dashboard seeded with 30 days of realistic data.
3. Golden path: الوكلاء → open "سالم" → التجربة (playground) → المعرفة (add source) → القنوات (embed snippet) → صندوق المحادثات (takeover the escalated conversation).

## Blockers (external — cannot be resolved in this environment)
1. **TurboStarter Core Kit** license/repo (mandated foundation) — equivalent architecture implemented; see DECISIONS D1.
2. **Meta WhatsApp production** — app review, WABA, phone number ID, permanent token. Webhook + sandbox pipeline ready.
3. **Saudi PSP** (Moyasar/PayTabs/Tap) credentials for Mada/Apple Pay — sandbox checkout only.
4. **ZATCA e-invoicing** legal review — draft notices shown.
5. **Native mobile builds** — no Xcode/Android toolchain or store accounts; responsive web app covers the companion scope.

## Next executable tasks (priority order)
1. Swap `src/lib/server/rag.ts#retrieve` to pgvector + multilingual embeddings (interface unchanged).
2. Move knowledge ingestion to a background queue (BullMQ) — engine already separates extract/chunk/embed.
3. Wire PSP checkout + webhook-driven plan state; enable `isSandboxBilling()=false` gate.
4. WhatsApp embedded signup + template messaging once Meta approval lands.
5. Add conversation-transcript analytics events for P1 knowledge-gap suggestions.

## Resume commands
```bash
bun run dev            # app on :3000 (already running)
bun run db:push        # sync schema
bun run lint           # eslint
bunx tsc --noEmit      # typecheck
curl -X POST localhost:3000/api/auth/demo-login   # seed + session (demo@wasil.ai / demo1234)
```
