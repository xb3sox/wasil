import { logger } from "@workspace/shared/logger";

import {
  checkAndConsumeRateLimits,
  extractClientIp,
  rateLimitIpKey,
} from "../modules/abuse/rate-limiter";

import type { RateLimitBucketSpec } from "../modules/abuse/rate-limiter";

const HOUR_MS = 60 * 60 * 1000;

/** Per client IP: a person rarely needs more than a few messages an hour. */
export const CONTACT_FORM_IP_LIMIT_PER_HOUR = 5;
/** All senders together: caps the support inbox if many IPs flood it. */
export const CONTACT_FORM_GLOBAL_LIMIT_PER_HOUR = 100;

/**
 * Counts one public contact-form submission against the shared Postgres
 * limiter. Returns false when the sender (or everyone together) is over the
 * limit, or when the limiter is unreachable: a public form that sends email
 * fails closed.
 */
export async function consumeContactFormLimit(
  headers: Headers,
  nowMs = Date.now(),
): Promise<boolean> {
  const ipKey = rateLimitIpKey(extractClientIp(headers));
  const buckets: RateLimitBucketSpec[] = [
    {
      scope: "ip",
      key: "contact-form:all",
      limit: CONTACT_FORM_GLOBAL_LIMIT_PER_HOUR,
      windowMs: HOUR_MS,
    },
  ];
  if (ipKey) {
    buckets.push({
      scope: "ip",
      key: `contact-form:${ipKey}`,
      limit: CONTACT_FORM_IP_LIMIT_PER_HOUR,
      windowMs: HOUR_MS,
    });
  }

  try {
    const outcome = await checkAndConsumeRateLimits(buckets, nowMs, "closed");
    return outcome.allowed;
  } catch (error) {
    logger.error(error, "Contact form rate limit unavailable");
    return false;
  }
}
