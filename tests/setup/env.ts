import { TEST_DB_URL } from "./db-url";

/**
 * Runs before ANY app module import in every test worker (vitest setupFiles).
 * Everything src/lib/server/config.ts reads is pinned here so the suite is
 * deterministic and never touches real secrets or the runtime DB:
 *  - DATABASE_URL → throwaway sqlite file (see db-url.ts)
 *  - AUTH_SECRET  → fixed ≥16 chars, so crypto.ts derives a real AES-256-GCM
 *    key (field-encryption roundtrip tests) and config.ts never writes a
 *    persisted .auth-secret file
 *  - WHATSAPP_APP_SECRET → enables the HMAC path in /api/webhooks/whatsapp
 *    (tampered signature must yield 401, not the unconfigured 503)
 *  - EMAIL_WEBHOOK_SECRET → same law for /api/webhooks/email (C4-a): the
 *    HMAC gate is CONFIGURED so tampered signatures yield 401, not 503
 *  - STRIPE_SECRET_KEY + STRIPE_WEBHOOK_SECRET → enable signature
 *    verification in /api/billing/webhook (tampered signature must yield 400)
 */
process.env.DATABASE_URL = TEST_DB_URL;
// Object.assign because Next's ambient types mark NODE_ENV read-only.
// vitest defaults NODE_ENV to "test"; this guarantees it for direct runs.
Object.assign(process.env, { NODE_ENV: process.env.NODE_ENV ?? "test" });
process.env.AUTH_SECRET = "vitest-suite-secret-0123456789abcdef";
process.env.WHATSAPP_APP_SECRET = "whsec_vitest_whatsapp_app_secret";
process.env.EMAIL_WEBHOOK_SECRET = "whsec_vitest_email_webhook_secret";
process.env.STRIPE_SECRET_KEY = "sk_test_vitest_dummy_secret_key";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_vitest_stripe_webhook_secret";
