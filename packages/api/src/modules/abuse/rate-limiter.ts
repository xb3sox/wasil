import { createMiddleware } from "hono/factory";
import { isIP } from "node:net";

import { HttpStatusCode, NodeEnv } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { env } from "../../env";

import type { Context } from "hono";

export type RateLimitScope = "ip" | "session" | "workspace";
export type TrustedProxyProvider =
  | "none"
  | "cloudflare"
  | "vercel"
  | "forwarded";

export interface RateLimitBucketSpec {
  scope: RateLimitScope;
  key: string;
  limit: number;
  windowMs: number;
}

export interface RateLimitExceededInfo {
  scope: RateLimitScope;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

export interface RateLimitOutcome {
  allowed: boolean;
  exceeded?: RateLimitExceededInfo;
  headers: Record<string, string>;
}

interface StoredBucket {
  timestamps: number[];
  windowMs: number;
}

const MAX_EPHEMERAL_KEYS = 10_000;
const MAX_WORKSPACE_KEYS = 50_000;

// Isolate workspace buckets from ephemeral IP/session floods and enforce true LRU eviction.
const ephemeralRateLimitStore = new Map<string, StoredBucket>();
const workspaceRateLimitStore = new Map<string, StoredBucket>();

function getStoreForScope(scope: RateLimitScope): {
  store: Map<string, StoredBucket>;
  maxKeys: number;
} {
  if (scope === "workspace") {
    return { store: workspaceRateLimitStore, maxKeys: MAX_WORKSPACE_KEYS };
  }
  return { store: ephemeralRateLimitStore, maxKeys: MAX_EPHEMERAL_KEYS };
}

function touchLruBucket(
  store: Map<string, StoredBucket>,
  key: string,
  bucket: StoredBucket,
): void {
  store.delete(key);
  store.set(key, bucket);
}

function pruneExpiredKeys(
  store: Map<string, StoredBucket>,
  maxKeys: number,
  nowMs: number,
): void {
  for (const [key, entry] of store.entries()) {
    const active = entry.timestamps.filter((ts) => ts > nowMs - entry.windowMs);
    if (active.length === 0) {
      store.delete(key);
    } else if (active.length !== entry.timestamps.length) {
      entry.timestamps = active;
    }
  }

  while (store.size > maxKeys) {
    const oldestKey = store.keys().next().value;
    if (typeof oldestKey !== "string") {
      break;
    }
    store.delete(oldestKey);
  }
}

let hasLoggedUnresolvedClientIp = false;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function validateSingleIp(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && isIP(trimmed) !== 0 ? trimmed : null;
}

function extractRightmostValidIp(headerValue: string | null): string | null {
  if (!headerValue) {
    return null;
  }
  const validHops = headerValue
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && isIP(part) !== 0);
  return validHops[validHops.length - 1] ?? null;
}

function extractSocketRemoteAddress(c: Context): string | null {
  const rawEnv: unknown = c.env;
  if (!isRecord(rawEnv) || !("incoming" in rawEnv)) {
    return null;
  }
  const incoming = rawEnv.incoming;
  if (!isRecord(incoming) || !("socket" in incoming)) {
    return null;
  }
  const socket = incoming.socket;
  if (!isRecord(socket) || !("remoteAddress" in socket)) {
    return null;
  }
  return typeof socket.remoteAddress === "string"
    ? validateSingleIp(socket.remoteAddress)
    : null;
}

let trustedProxyProviderTestOverride: TrustedProxyProvider | null = null;

export function setTrustedProxyProviderForTest(
  provider: TrustedProxyProvider | null,
): void {
  if (env.NODE_ENV === NodeEnv.PRODUCTION) {
    return;
  }
  trustedProxyProviderTestOverride = provider;
}

export function resolveTrustedProxyProvider(
  override?: TrustedProxyProvider,
): TrustedProxyProvider {
  if (override) {
    return override;
  }
  if (trustedProxyProviderTestOverride) {
    return trustedProxyProviderTestOverride;
  }
  if (env.TRUSTED_PROXY_PROVIDER) {
    return env.TRUSTED_PROXY_PROVIDER;
  }
  return env.NODE_ENV === NodeEnv.PRODUCTION ? "none" : "forwarded";
}

export function extractClientIp(
  headers: Headers,
  options?: {
    provider?: TrustedProxyProvider;
    remoteAddress?: string | null;
  },
): string | null {
  const provider = resolveTrustedProxyProvider(options?.provider);

  if (provider === "cloudflare") {
    const cfIp = validateSingleIp(headers.get("cf-connecting-ip"));
    if (cfIp) {
      return cfIp;
    }
  } else if (provider === "vercel") {
    const vercelIp = extractRightmostValidIp(
      headers.get("x-vercel-forwarded-for"),
    );
    if (vercelIp) {
      return vercelIp;
    }
    const realIp = validateSingleIp(headers.get("x-real-ip"));
    if (realIp) {
      return realIp;
    }
  } else if (provider === "forwarded") {
    const forwardedIp = extractRightmostValidIp(headers.get("x-forwarded-for"));
    if (forwardedIp) {
      return forwardedIp;
    }
    const realIp = validateSingleIp(headers.get("x-real-ip"));
    if (realIp) {
      return realIp;
    }
  }

  return validateSingleIp(options?.remoteAddress);
}

export function extractClientIpFromContext(c: Context): string | null {
  return extractClientIp(c.req.raw.headers, {
    remoteAddress: extractSocketRemoteAddress(c),
  });
}

export function resetRateLimiterStore(): void {
  ephemeralRateLimitStore.clear();
  workspaceRateLimitStore.clear();
  hasLoggedUnresolvedClientIp = false;
}

export function getRateLimiterStoreSizesForTest(): {
  ephemeral: number;
  workspace: number;
} {
  return {
    ephemeral: ephemeralRateLimitStore.size,
    workspace: workspaceRateLimitStore.size,
  };
}

export function checkAndConsumeRateLimits(
  buckets: RateLimitBucketSpec[],
  nowMs = Date.now(),
): RateLimitOutcome {
  if (ephemeralRateLimitStore.size > MAX_EPHEMERAL_KEYS) {
    pruneExpiredKeys(ephemeralRateLimitStore, MAX_EPHEMERAL_KEYS, nowMs);
  }
  if (workspaceRateLimitStore.size > MAX_WORKSPACE_KEYS) {
    pruneExpiredKeys(workspaceRateLimitStore, MAX_WORKSPACE_KEYS, nowMs);
  }

  const evaluated: Array<{
    spec: RateLimitBucketSpec;
    store: Map<string, StoredBucket>;
    maxKeys: number;
    activeTimestamps: number[];
  }> = [];

  for (const spec of buckets) {
    const { store, maxKeys } = getStoreForScope(spec.scope);
    const cutoff = nowMs - spec.windowMs;
    const existing = store.get(spec.key)?.timestamps ?? [];
    const activeTimestamps = existing.filter((ts) => ts > cutoff);
    evaluated.push({ spec, store, maxKeys, activeTimestamps });
  }

  // Phase 1: validate every bucket before recording the request in any bucket
  for (const item of evaluated) {
    if (item.activeTimestamps.length >= item.spec.limit) {
      touchLruBucket(item.store, item.spec.key, {
        timestamps: item.activeTimestamps,
        windowMs: item.spec.windowMs,
      });

      const oldestTs = item.activeTimestamps[0] ?? nowMs;
      const resetAtMs = oldestTs + item.spec.windowMs;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((resetAtMs - nowMs) / 1000),
      );
      const headers: Record<string, string> = {
        "Retry-After": String(retryAfterSeconds),
        "X-RateLimit-Scope": item.spec.scope,
        "X-RateLimit-Limit": String(item.spec.limit),
        "X-RateLimit-Remaining": "0",
        "X-RateLimit-Reset": String(Math.ceil(resetAtMs / 1000)),
      };

      return {
        allowed: false,
        exceeded: {
          scope: item.spec.scope,
          limit: item.spec.limit,
          remaining: 0,
          resetAtMs,
          retryAfterSeconds,
        },
        headers,
      };
    }
  }

  // Phase 2: commit hit across all buckets and return tightest remaining headers
  let tightestRemaining = Number.POSITIVE_INFINITY;
  let tightestLimit = 0;
  let tightestResetAtMs = nowMs + 60_000;

  for (const item of evaluated) {
    const nextTimestamps = [...item.activeTimestamps, nowMs];
    touchLruBucket(item.store, item.spec.key, {
      timestamps: nextTimestamps,
      windowMs: item.spec.windowMs,
    });

    if (item.store.size > item.maxKeys) {
      pruneExpiredKeys(item.store, item.maxKeys, nowMs);
    }

    const remaining = Math.max(0, item.spec.limit - nextTimestamps.length);
    const oldestTs = nextTimestamps[0] ?? nowMs;
    const resetAtMs = oldestTs + item.spec.windowMs;
    if (remaining < tightestRemaining) {
      tightestRemaining = remaining;
      tightestLimit = item.spec.limit;
      tightestResetAtMs = resetAtMs;
    }
  }

  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(tightestLimit),
    "X-RateLimit-Remaining": String(
      Number.isFinite(tightestRemaining) ? tightestRemaining : 0,
    ),
    "X-RateLimit-Reset": String(Math.ceil(tightestResetAtMs / 1000)),
  };

  return {
    allowed: true,
    headers,
  };
}

export function throwRateLimitExceeded(exceeded: RateLimitExceededInfo): never {
  throw new HttpException(HttpStatusCode.TOO_MANY_REQUESTS, {
    code: "rate_limit.exceeded",
    message: `Rate limit exceeded for ${exceeded.scope}. Retry after ${exceeded.retryAfterSeconds} seconds.`,
    headers: {
      "Retry-After": String(exceeded.retryAfterSeconds),
      "X-RateLimit-Scope": exceeded.scope,
      "X-RateLimit-Limit": String(exceeded.limit),
      "X-RateLimit-Remaining": "0",
      "X-RateLimit-Reset": String(Math.ceil(exceeded.resetAtMs / 1000)),
    },
  });
}

export function createGlobalIpRateLimitMiddleware(
  options: { limit?: number; windowMs?: number } = {},
) {
  const limit = options.limit ?? 300;
  const windowMs = options.windowMs ?? 60_000;

  return createMiddleware(async (c, next) => {
    const clientIp = extractClientIpFromContext(c);
    if (clientIp === null) {
      if (env.NODE_ENV === NodeEnv.PRODUCTION && !hasLoggedUnresolvedClientIp) {
        hasLoggedUnresolvedClientIp = true;
        logger.warn(
          "Unable to resolve client IP in production; skipping global IP rate limit to avoid collapsing tenants into a shared bucket. Set TRUSTED_PROXY_PROVIDER or expose socket remoteAddress.",
        );
      }
      await next();
      return;
    }

    const outcome = checkAndConsumeRateLimits([
      {
        scope: "ip",
        key: `global:ip:${clientIp}`,
        limit,
        windowMs,
      },
    ]);

    if (!outcome.allowed && outcome.exceeded) {
      throwRateLimitExceeded(outcome.exceeded);
    }

    await next();

    for (const [header, value] of Object.entries(outcome.headers)) {
      if (!c.res.headers.has(header)) {
        c.res.headers.set(header, value);
      }
    }
  });
}
