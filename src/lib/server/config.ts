import "server-only";
import { z } from "zod";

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
  // Stripe live billing (all optional — billing falls back to the sandbox flow
  // when unset; see isStripeConfigured + src/lib/server/billing.ts).
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  STRIPE_PRICE_STARTER: z.string().min(1).optional(),
  STRIPE_PRICE_GROWTH: z.string().min(1).optional(),
  STRIPE_PRICE_BUSINESS: z.string().min(1).optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // Unknown/invalid env values — fall back to defaults rather than crash, but
  // make the problem loud in the logs.
  console.warn("[config] invalid environment values — using safe defaults:", parsed.error.flatten().fieldErrors);
}

const env = parsed.success
  ? parsed.data
  : (envSchema.parse({ NODE_ENV: process.env.NODE_ENV ?? "development" }) as z.infer<typeof envSchema>);

export const IS_PROD = env.NODE_ENV === "production";

/** Demo mode: explicit override wins; otherwise ON in dev/sandbox, OFF in prod. */
export const DEMO_MODE: boolean = (env.DEMO_MODE ?? (IS_PROD ? "false" : "true")) === "true";

/** Absolute base URL used in emails/links. Required in production. */
export const APP_URL: string = env.APP_URL ?? (IS_PROD ? "" : "http://localhost:3000");

export const AUTH_SECRET = env.AUTH_SECRET ?? "";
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

export const STRIPE_SECRET_KEY = env.STRIPE_SECRET_KEY ?? "";
export const STRIPE_WEBHOOK_SECRET = env.STRIPE_WEBHOOK_SECRET ?? "";
export const STRIPE_PRICE_STARTER = env.STRIPE_PRICE_STARTER ?? "";
export const STRIPE_PRICE_GROWTH = env.STRIPE_PRICE_GROWTH ?? "";
export const STRIPE_PRICE_BUSINESS = env.STRIPE_PRICE_BUSINESS ?? "";

/**
 * Live Stripe billing gate: secret key + all three paid-plan prices configured.
 * Partial setups stay sandbox EXCEPT for the subscribe route, which treats a
 * present secret with a missing per-plan price as "plan not enabled for live
 * payment" (503) — never silently re-activating paid plans for free.
 */
export function isStripeConfigured(): boolean {
  return Boolean(STRIPE_SECRET_KEY && STRIPE_PRICE_STARTER && STRIPE_PRICE_GROWTH && STRIPE_PRICE_BUSINESS);
}

/** Boot-time gate for production deploys: crash early on unusable config. */
export function assertProductionConfig(): void {
  const problems: string[] = [];
  if (IS_PROD && !APP_URL) problems.push("APP_URL is required in production (absolute base URL for email links)");
  if (IS_PROD && !AUTH_SECRET) problems.push("AUTH_SECRET is required in production (min 16 chars)");
  if (problems.length) throw new Error(`[config] production misconfiguration:\n- ${problems.join("\n- ")}`);
}
