# Wasil AI — واصل AI — PROGRESS.md

## Current phase
**Phase 9–10 (VERIFY + release preparation) — build complete, browser-verified.**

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
