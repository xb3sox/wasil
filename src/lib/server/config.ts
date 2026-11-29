import "server-only";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { logWarn } from "./logger";

/**
 * Central environment configuration — the single place that reads process.env.
 * Fails fast on genuinely-broken production config; warns (never crashes) in
 * development/sandbox so the local demo keeps booting without any env setup.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DEMO_MODE: z.enum(["true", "false"]).optional(),
  APP_URL: z.string().url().optional(),
  AUTH_SECRET: z.string().min(16).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().optional(),
  AI_PROVIDER: z.enum(["zai", "openai"]).optional(),
  AI_API_KEY: z.string().min(1).optional(),
  AI_BASE_URL: z.string().url().optional(),
  AI_CHAT_MODEL: z.string().optional(),
  REDIS_URL: z.string().optional(),
  CRON_SECRET: z.string().min(16).optional(),
  // Proxy trust for rate-limit IP keying (F-05): "false" = this deployment is
  // exposed without our Caddy gateway → header-derived IPs are untrusted and
  // limits degrade to a shared bucket (documented in ratelimit.ts).
  TRUST_PROXY: z.enum(["true", "false"]).optional(),
  // WhatsApp Cloud API app secret — HMAC verification key for inbound
  // webhooks (F-21: previously read directly from process.env, bypassing
  // this schema; it is fail-closed 503 when unset, so optional here).
  WHATSAPP_APP_SECRET: z.string().min(1).optional(),
  // Email support channel — HMAC verification key for the provider-agnostic
  // inbound webhook (POST /api/webhooks/email). Same law as the WhatsApp
  // secret above: unset = the webhook refuses ingestion (404 in prod, 503
  // elsewhere), so optional here. The OUTBOUND side rides RESEND_API_KEY.
  EMAIL_WEBHOOK_SECRET: z.string().min(1).optional(),
  // ISSUE-034: boot-time schema push opt-in. Default OFF — the destructive
  // `prisma db push --accept-data-loss` no longer runs on every container
  // boot; operators opt in explicitly (first-boot provisioning). When
  // ISSUE-014 (migrations) lands, `prisma migrate deploy` becomes the
  // documented deploy step and this flag stays emergency-only.
  BOOTSTRAP_DB: z.enum(["1", "true", "0", "false"]).optional(),
  // ISSUE-034: SIGTERM/SIGINT drain grace window (ms) before forced exit 0.
  DRAIN_GRACE_MS: z.string().regex(/^\d+$/).optional(),
  // ISSUE-034: install the full container signal/crash policy (drain + exit
  // 1). Containers set this in the Dockerfile; the sandbox dev standalone
  // never sets it, so watchdog pkills stay instant (no 10s stall).
  ENABLE_DRAIN: z.enum(["1", "true", "0", "false"]).optional(),
  // Stripe live billing (all optional — billing falls back to the sandbox flow
  // when unset; see isStripeConfigured + src/lib/server/billing.ts).
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  STRIPE_PRICE_STARTER: z.string().min(1).optional(),
  STRIPE_PRICE_GROWTH: z.string().min(1).optional(),
  STRIPE_PRICE_BUSINESS: z.string().min(1).optional(),
  // ISSUE-027: payments provider selection + the Saudi PSP (Moyasar) slots.
  // PAYMENTS_PROVIDER unset = legacy auto-detect (stripe when the STRIPE_*
  // keys are fully configured, else the inert sandbox adapter).
  PAYMENTS_PROVIDER: z.enum(["", "sandbox", "stripe", "moyasar"]).optional(),
  MOYASAR_SECRET_KEY: z.string().min(1).optional(),
  MOYASAR_WEBHOOK_SECRET: z.string().min(1).optional(),
  // ISSUE-028 (D44): ZATCA e-invoicing slots — groundwork only. The QR TLV
  // encoder needs just the seller identity; the Fatoora client stub is
  // fail-closed without the full sandbox/production credential set. No live
  // call is possible until credentials exist outside this environment.
  ZATCA_MODE: z.enum(["", "disabled", "sandbox", "production"]).optional(),
  ZATCA_BASE_URL: z.string().url().optional(),
  ZATCA_CLIENT_ID: z.string().min(1).optional(),
  ZATCA_CLIENT_SECRET: z.string().min(1).optional(),
  ZATCA_SELLER_NAME: z.string().min(1).optional(),
  ZATCA_SELLER_VAT: z.string().min(1).optional(),
  // ISSUE-015: object storage for raw knowledge files. Unset = local backend
  // under STORAGE_LOCAL_DIR (zero behavior change); `s3` selects the
  // SigV4-compatible backend and requires the S3_* vars (validated at
  // getStorage() selection time, not boot — missing vars only matter when
  // the backend is actually used).
  STORAGE_BACKEND: z.enum(["local", "s3"]).optional(),
  STORAGE_LOCAL_DIR: z.string().min(1).optional(),
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().min(1).optional(),
  S3_BUCKET: z.string().min(1).optional(),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // Unknown/invalid env values — fall back to defaults rather than crash, but
  // make the problem loud in the logs.
  logWarn("[config] invalid environment values — using safe defaults", { fields: parsed.error.flatten().fieldErrors });
}

const env = parsed.success
  ? parsed.data
  : (envSchema.parse({ NODE_ENV: process.env.NODE_ENV ?? "development" }) as z.infer<typeof envSchema>);

export const IS_PROD = env.NODE_ENV === "production";

/** Demo mode: explicit override wins; otherwise ON in dev/sandbox, OFF in prod. */
export const DEMO_MODE: boolean = (env.DEMO_MODE ?? (IS_PROD ? "false" : "true")) === "true";

/** ISSUE-034: boot-time `prisma db push` bootstrap opt-in (default OFF). */
export const BOOTSTRAP_DB: boolean = env.BOOTSTRAP_DB === "1" || env.BOOTSTRAP_DB === "true";

/** ISSUE-034: SIGTERM drain grace window in ms (default 10s). */
export const DRAIN_GRACE_MS: number = env.DRAIN_GRACE_MS ? parseInt(env.DRAIN_GRACE_MS, 10) : 10_000;

/** ISSUE-034: container signal/crash policy switch (default OFF — sandbox safe). */
export const ENABLE_DRAIN: boolean = env.ENABLE_DRAIN === "1" || env.ENABLE_DRAIN === "true";

/** Absolute base URL used in emails/links. Falls back to the request origin at runtime. */
export const APP_URL: string = env.APP_URL ?? (IS_PROD ? "" : "http://localhost:3000");

/**
 * Production fallback for a missing AUTH_SECRET: generate a random secret and
 * persist it beside the database so it survives restarts. Why not crash? The
 * one-click platform deploy has no env-config surface — a hard gate here
 * turned every deploy into a gateway 500 (D18). Auto-generation is strictly
 * safer than the previous alternatives: an empty secret silently DISABLES
 * field encryption (crypto.ts), while a crash takes the whole app down.
 * Operators who set AUTH_SECRET explicitly always win.
 */
function resolveAuthSecret(raw: string | undefined, isProd: boolean): { secret: string; generated: boolean } {
  // Build phase (next build runs with NODE_ENV=production) must NOT generate:
  // the secret would be baked into the artifact and shared by every deployment.
  if (process.env.NEXT_PHASE === "phase-production-build") return { secret: raw ?? "", generated: false };
  if (raw && raw.length >= 16) return { secret: raw, generated: false };
  if (!isProd) return { secret: raw ?? "", generated: false };
  const fallback = (): string => randomBytes(32).toString("base64url");
  try {
    // Persist next to the SQLite database (same volume in every deployment).
    const dbUrl = process.env.DATABASE_URL ?? "";
    const dbFile = dbUrl.startsWith("file:") ? dbUrl.slice("file:".length) : "";
    const dir = dbFile ? dirname(dbFile) : process.cwd();
    const secretPath = join(dir, ".auth-secret");
    let persisted = "";
    try {
      persisted = readFileSync(secretPath, "utf8").trim();
    } catch {
      /* first boot — no secret yet */
    }
    if (persisted.length >= 32) return { secret: persisted, generated: true };
    const secret = fallback();
    mkdirSync(dir, { recursive: true });
    writeFileSync(secretPath, `${secret}\n`, { mode: 0o600 });
    return { secret, generated: true };
  } catch {
    // Read-only filesystem — degrade to an ephemeral per-boot secret
    // (sessions/encryption reset on restart; still better than crashing).
    return { secret: fallback(), generated: true };
  }
}

const resolvedAuth = resolveAuthSecret(env.AUTH_SECRET, IS_PROD);
if (resolvedAuth.generated) {
  logWarn(
    "[config] AUTH_SECRET not set — generated a per-deployment secret and persisted it beside the database. " +
      "Set AUTH_SECRET in the deployment environment to control rotation explicitly.",
  );
}

export const AUTH_SECRET = resolvedAuth.secret;
export const RESEND_API_KEY = env.RESEND_API_KEY ?? "";
export const EMAIL_FROM = env.EMAIL_FROM ?? "Wasil AI <onboarding@resend.dev>";
export const AI_PROVIDER = env.AI_PROVIDER ?? "zai";
export const AI_API_KEY = env.AI_API_KEY ?? "";
export const AI_BASE_URL = env.AI_BASE_URL ?? "";
export const AI_CHAT_MODEL = env.AI_CHAT_MODEL ?? "";
export const REDIS_URL = env.REDIS_URL ?? "";
export const CRON_SECRET = env.CRON_SECRET ?? "";
export const TRUST_PROXY = env.TRUST_PROXY !== "false"; // default: trust our gateway
export const WHATSAPP_APP_SECRET = env.WHATSAPP_APP_SECRET ?? "";
export const EMAIL_WEBHOOK_SECRET = env.EMAIL_WEBHOOK_SECRET ?? "";

export const STRIPE_SECRET_KEY = env.STRIPE_SECRET_KEY ?? "";
export const STRIPE_WEBHOOK_SECRET = env.STRIPE_WEBHOOK_SECRET ?? "";
export const STRIPE_PRICE_STARTER = env.STRIPE_PRICE_STARTER ?? "";
export const STRIPE_PRICE_GROWTH = env.STRIPE_PRICE_GROWTH ?? "";
export const STRIPE_PRICE_BUSINESS = env.STRIPE_PRICE_BUSINESS ?? "";

// ISSUE-027: payments provider selection (sandbox|stripe|moyasar) + the
// Moyasar (Saudi PSP) slots — consumed by src/lib/server/payments/adapter.ts.
export const PAYMENTS_PROVIDER = env.PAYMENTS_PROVIDER ?? "";
export const MOYASAR_SECRET_KEY = env.MOYASAR_SECRET_KEY ?? "";
export const MOYASAR_WEBHOOK_SECRET = env.MOYASAR_WEBHOOK_SECRET ?? "";

// ISSUE-028 (D44): ZATCA groundwork slots — consumed by
// src/lib/server/zatca.ts. Empty defaults keep the app byte-identical; the
// QR encoder validates seller identity lazily (only when a QR is requested).
export const ZATCA_MODE = env.ZATCA_MODE ?? "";
export const ZATCA_BASE_URL = env.ZATCA_BASE_URL ?? "";
export const ZATCA_CLIENT_ID = env.ZATCA_CLIENT_ID ?? "";
export const ZATCA_CLIENT_SECRET = env.ZATCA_CLIENT_SECRET ?? "";
export const ZATCA_SELLER_NAME = env.ZATCA_SELLER_NAME ?? "";
export const ZATCA_SELLER_VAT = env.ZATCA_SELLER_VAT ?? "";

// ISSUE-015 (D42): object storage selection. Local default keeps the app
// byte-identical with no env set; the s3 backend requires the S3_* vars
// (checked when storage is first used, see src/lib/server/storage.ts).
export const STORAGE_BACKEND = env.STORAGE_BACKEND === "s3" ? "s3" : "local";
export const STORAGE_LOCAL_DIR = env.STORAGE_LOCAL_DIR ?? "./data/storage";
export const S3_ENDPOINT = env.S3_ENDPOINT ?? "";
export const S3_REGION = env.S3_REGION ?? "us-east-1";
export const S3_BUCKET = env.S3_BUCKET ?? "";
export const S3_ACCESS_KEY_ID = env.S3_ACCESS_KEY_ID ?? "";
export const S3_SECRET_ACCESS_KEY = env.S3_SECRET_ACCESS_KEY ?? "";

/**
 * ISSUE-030: "live WhatsApp" is defined in exactly ONE place — the same
 * slot the webhook verifies against (WHATSAPP_APP_SECRET). The simulator
 * reads this gate so a spoofed inbound can never enter a live pipeline.
 */
export function isWhatsAppLiveConfigured(): boolean {
  return WHATSAPP_APP_SECRET.length > 0;
}

/**
 * Live Stripe billing gate: secret key + all three paid-plan prices configured.
 * Partial setups stay sandbox EXCEPT for the subscribe route, which treats a
 * present secret with a missing per-plan price as "plan not enabled for live
 * payment" (503) — never silently re-activating paid plans for free.
 */
export function isStripeConfigured(): boolean {
  return Boolean(STRIPE_SECRET_KEY && STRIPE_PRICE_STARTER && STRIPE_PRICE_GROWTH && STRIPE_PRICE_BUSINESS);
}

/**
 * Boot-time gate for production deploys: crash early on unusable config.
 * AUTH_SECRET is intentionally NOT checked here — config.ts auto-generates
 * and persists one when unset (see resolveAuthSecret), so it can never be
 * empty in production. APP_URL is only a hard requirement when outbound
 * email is configured: its only consumers are absolute links in emails
 * (auth.ts baseUrl() already falls back to the request origin) and Stripe
 * redirects (gated behind isStripeConfigured).
 */
export function assertProductionConfig(): void {
  const problems: string[] = [];
  if (IS_PROD && !APP_URL && RESEND_API_KEY)
    problems.push("APP_URL is required in production when email sending is configured (absolute base URL for email links)");
  if (problems.length) throw new Error(`[config] production misconfiguration:\n- ${problems.join("\n- ")}`);
}
