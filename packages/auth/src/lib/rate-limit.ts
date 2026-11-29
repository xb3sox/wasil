import { consumeRateLimitBuckets } from "@workspace/db/rate-limit";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";

import type { BetterAuthOptions } from "better-auth";

/**
 * Internal header carrying the client IP the API resolved under
 * TRUSTED_PROXY_PROVIDER. The API router strips any client-sent copy and sets
 * it before calling the Better Auth handler, so Better Auth never trusts raw
 * forwarding headers itself. When it is absent in production, Better Auth
 * falls back to one shared bucket per path (fail conservative).
 */
export const CLIENT_IP_HEADER = "x-wasil-client-ip";

const STORE_UNAVAILABLE_RETRY_AFTER_SECONDS = 5;

type AuthRateLimitStorage = NonNullable<
  NonNullable<BetterAuthOptions["rateLimit"]>["customStorage"]
>;

/**
 * Better Auth storage on the shared Postgres `rate_limit_bucket` table, so
 * brute-force limits hold across instances and deploys. Fails closed: if the
 * store is unreachable the request is rejected with 429 rather than allowed.
 */
export const authRateLimitStorage: AuthRateLimitStorage = {
  async consume(key, rule) {
    const nowMs = Date.now();
    try {
      const [state] = await consumeRateLimitBuckets(
        db,
        [{ scope: "auth", key, limit: rule.max, windowMs: rule.window * 1000 }],
        nowMs,
      );
      if (state?.allowed) {
        return { allowed: true, retryAfter: null };
      }
      return {
        allowed: false,
        retryAfter: Math.max(
          1,
          Math.ceil(((state?.resetAtMs ?? nowMs) - nowMs) / 1000),
        ),
      };
    } catch (error) {
      logger.error("Auth rate-limit store unavailable; failing closed", error);
      return {
        allowed: false,
        retryAfter: STORE_UNAVAILABLE_RETRY_AFTER_SECONDS,
      };
    }
  },
};

/**
 * Better Auth rate limits (window in seconds, per client IP and path). Enabled
 * in production by Better Auth's default; tests opt in explicitly.
 */
export const authRateLimit = {
  window: 60,
  max: 100,
  customStorage: authRateLimitStorage,
  customRules: {
    "/sign-in/*": { window: 60, max: 10 },
    "/sign-up/*": { window: 60, max: 5 },
    "/request-password-reset": { window: 300, max: 5 },
    "/forget-password/*": { window: 300, max: 5 },
    "/reset-password": { window: 300, max: 10 },
    "/send-verification-email": { window: 300, max: 5 },
    "/email-otp/*": { window: 300, max: 10 },
    "/magic-link/verify": { window: 60, max: 10 },
    "/two-factor/*": { window: 60, max: 10 },
  },
} satisfies NonNullable<BetterAuthOptions["rateLimit"]>;
