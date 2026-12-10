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

/** Waitlist signups (issue #582): each one can send a confirmation email. */
export const WAITLIST_IP_LIMIT_PER_HOUR = 5;
export const WAITLIST_GLOBAL_LIMIT_PER_HOUR = 300;

/**
 * Counts one public contact-form submission against the shared Postgres
 * limiter. Returns false when the sender (or everyone together) is over the
 * limit, or when the limiter is unreachable: a public form that sends email
 * fails closed.
 */
export const consumeContactFormLimit = (headers: Headers, nowMs = Date.now()) =>
  consumePublicFormLimit(
    {
      name: "contact-form",
      ipLimit: CONTACT_FORM_IP_LIMIT_PER_HOUR,
      globalLimit: CONTACT_FORM_GLOBAL_LIMIT_PER_HOUR,
    },
    headers,
    nowMs,
  );

/** The same, for the landing page's waitlist form (issue #582). */
export const consumeWaitlistLimit = (headers: Headers, nowMs = Date.now()) =>
  consumePublicFormLimit(
    {
      name: "waitlist",
      ipLimit: WAITLIST_IP_LIMIT_PER_HOUR,
      globalLimit: WAITLIST_GLOBAL_LIMIT_PER_HOUR,
    },
    headers,
    nowMs,
  );

interface PublicFormLimit {
  name: string;
  ipLimit: number;
  globalLimit: number;
}

async function consumePublicFormLimit(
  { name, ipLimit, globalLimit }: PublicFormLimit,
  headers: Headers,
  nowMs: number,
): Promise<boolean> {
  const ipKey = rateLimitIpKey(extractClientIp(headers));
  const buckets: RateLimitBucketSpec[] = [
    {
      scope: "ip",
      key: `${name}:all`,
      limit: globalLimit,
      windowMs: HOUR_MS,
    },
  ];
  if (ipKey) {
    buckets.push({
      scope: "ip",
      key: `${name}:${ipKey}`,
      limit: ipLimit,
      windowMs: HOUR_MS,
    });
  }

  try {
    const outcome = await checkAndConsumeRateLimits(buckets, nowMs, "closed");
    return outcome.allowed;
  } catch (error) {
    logger.error(error, `${name} rate limit unavailable`);
    return false;
  }
}
