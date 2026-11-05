# Task 1-b — Real Stripe Billing (agent record)

## What was implemented
Live Stripe subscription billing wired into the existing billing flow, with the
sandbox path preserved byte-for-byte when Stripe env is absent (non-prod).

## Files changed
| File | Change |
|---|---|
| `src/lib/server/config.ts` | Added 5 optional STRIPE env vars (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER/GROWTH/BUSINESS`) + exported `isStripeConfigured()` (secret + all 3 price IDs). `IS_PROD` already existed. |
| `src/lib/server/billing.ts` (NEW) | `getStripe()` (lazy SDK client, null when unconfigured), `stripePriceIdForPlan(plan)` (TRIAL/ENTERPRISE → null), `getOrCreateCustomer(org)` (reuses `stripeCustomerId`, else creates + persists), `createCheckoutSession({orgId, customerId, plan, priceId})` (mode subscription, metadata on session + subscription, `success_url` `/?view=billing&stripe=success`, `cancel_url` `…stripe=cancel`, `allow_promotion_codes`). |
| `src/app/api/billing/subscribe/route.ts` | Stripe path first (requireAuth("ADMIN") → customer → checkout session → audit PLAN_CHANGE `{stripe:true, sessionId}` → `jsonOk({url, plan})`); paid plan with secret but missing price ⇒ 503 (never free sandbox activation); sandbox path unchanged. |
| `src/app/api/billing/webhook/route.ts` (NEW, PUBLIC) | Mirrors whatsapp webhook (no guard). Raw body via `req.text()`, `stripe.webhooks.constructEventAsync(body, sig, STRIPE_WEBHOOK_SECRET)`, 1 MB body cap, 503 when unconfigured, 400 bad signature, 500 on handler failure (Stripe retries), 200 `{received:true}` for unhandled types. |
| `src/app/api/billing/plans/route.ts` | `sandbox` now reports `!isStripeConfigured() && isSandboxBilling()` so the UI can drop the sandbox banner when live. |
| `src/lib/api.ts` | `billing.plans()` type gained `sandbox: boolean`; `billing.subscribe()` → `{ ok?: boolean; url?: string; plan: PlanId }`. |
| `src/components/app/billing/billing-view.tsx` | `res.url` → `window.location.href` redirect; new `useEffect` consumes `?stripe=success|cancel` → toast + `history.replaceState` cleanup (auth-panel pattern) + query invalidation (immediate + 2.5 s re-fire for webhook race); sandbox banner only when `plans.data.sandbox`; confirm dialog uses `bl.confirmDescLive` when live. |
| `src/lib/i18n/dicts/ops.ts` | `bl.stripeSuccess` ("تم تفعيل الاشتراك" / "Subscription activated"), `bl.stripeCancel` ("تم إلغاء الدفع" / "Payment canceled"), `bl.confirmDescLive` (Stripe redirect copy) in ar + en. |
| `.env.example` (NEW) | 5 STRIPE vars with comments incl. webhook URL hint `/api/billing/webhook`. |

## Webhook state machine (documented in route)
- `checkout.session.completed` → apply metadata plan, `planActivatedAt=now`, set `stripeCustomerId` + `stripeSubscriptionId`, clear `trialEndsAt`, audit actorRef "stripe" (SYSTEM). Idempotent (plan+subscription match ⇒ skip).
- `customer.subscription.updated` → `active/trialing/past_due/unpaid`: plan untouched (dunning grace); `canceled` → plan TRIAL, subscription id null, `trialEndsAt` null, audit.
- `customer.subscription.deleted` → plan TRIAL, `stripeSubscriptionId` null (customer kept for re-subscribe), audit.
- Org resolution: metadata `orgId`, fallback lookup by `stripeCustomerId`.

## Env vars added (all optional)
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_GROWTH`, `STRIPE_PRICE_BUSINESS`

## Verification
- `bun run lint`: **0 errors, 1 pre-existing warning** (layout.tsx custom-font, not this task).
- Runtime smoke (dev server): `POST /api/billing/webhook` → 503 `WEBHOOK_NOT_CONFIGURED`; `POST /api/billing/subscribe` unauth → 401; `GET /api/billing/plans` → 200 `sandbox:true` (identical UI behavior without Stripe env).
- `tsc --noEmit`: only errors are the known schema-ahead-of-client class (`stripeCustomerId`/`stripeSubscriptionId`/`verifyTokenHash` exist in `schema.prisma` but not yet in generated `@prisma/client`) — same pre-existing class as whatsapp routes. Resolves when the owning migration step runs `prisma generate` (+ db push). No schema edit, no db push, no dev restart per instructions.

## Flow (5 lines)
1. Admin clicks a paid plan → `POST /api/billing/subscribe` (ADMIN-gated) → org gets/creates a Stripe customer → Checkout session opens with `{orgId, plan}` metadata and promotion codes allowed.
2. Admin pays on Stripe-hosted page → returns to `/?view=billing&stripe=success|cancel` → UI toasts (ar/en) and cleans the param.
3. Stripe delivers `checkout.session.completed` to the public webhook → signature-verified → org plan + `planActivatedAt` + customer/subscription ids applied, `trialEndsAt` cleared, audited as SYSTEM/"stripe".
4. Later lifecycle events: `updated` keeps plan during dunning (past_due/unpaid), drops to TRIAL on `canceled`; `deleted` drops to TRIAL.
5. Without Stripe env, everything falls back to the untouched sandbox activation flow (plans API reports `sandbox:true`; banner + sandbox confirm copy remain).
