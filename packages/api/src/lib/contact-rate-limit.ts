import { logger } from "@workspace/shared/logger";

import {
  checkAndConsumeRateLimits,
  extractClientIp,
  rateLimitIpKey,
} from "../modules/abuse/rate-limiter";
import {
  DEMO_CREATE_DOMAIN_LIMIT_PER_DAY,
  DEMO_CREATE_GLOBAL_LIMIT_PER_HOUR,
  DEMO_CREATE_IP_LIMIT_PER_HOUR,
} from "../modules/demo/config";

import type { RateLimitBucketSpec } from "../modules/abuse/rate-limiter";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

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

/**
 * The public demo bot form (issue #580): each demo reads a website and
 * embeds it, so it is limited per client IP, per store domain (a day) and in
 * total.
 */
export const consumeDemoBotLimit = (
  headers: Headers,
  domain: string,
  nowMs = Date.now(),
) =>
  consumePublicFormLimit(
    {
      name: "demo-bot",
      ipLimit: DEMO_CREATE_IP_LIMIT_PER_HOUR,
      globalLimit: DEMO_CREATE_GLOBAL_LIMIT_PER_HOUR,
      extra: [
        {
          scope: "ip",
          key: `demo-bot:domain:${domain}`,
          limit: DEMO_CREATE_DOMAIN_LIMIT_PER_DAY,
          windowMs: DAY_MS,
        },
      ],
    },
    headers,
    nowMs,
  );

interface PublicFormLimit {
  name: string;
  ipLimit: number;
  globalLimit: number;
  /** More buckets, all consumed together with the IP and global ones. */
  extra?: RateLimitBucketSpec[];
}

async function consumePublicFormLimit(
  { name, ipLimit, globalLimit, extra = [] }: PublicFormLimit,
  headers: Headers,
  nowMs: number,
): Promise<boolean> {
  const ipKey = rateLimitIpKey(extractClientIp(headers));
  const buckets: RateLimitBucketSpec[] = [
    ...extra,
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
