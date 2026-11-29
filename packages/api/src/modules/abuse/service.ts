import { and, eq, gte, sql } from "@workspace/db";
import { aiCostEvent, workspaceAbuseConfig } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { recordAuditEvent } from "../audit/service";
import { resolveWorkspaceEntitlements } from "../billing/entitlements";
import {
  checkAndConsumeRateLimits,
  rateLimitIpKey,
  throwRateLimitExceeded,
} from "./rate-limiter";

import type { RateLimitBucketSpec } from "./rate-limiter";
import type { SelectWorkspaceAbuseConfig } from "@workspace/db/schema";

export const DEFAULT_IP_REQUESTS_PER_MINUTE = 120;
export const DEFAULT_SESSION_REQUESTS_PER_MINUTE = 20;
export const RATE_LIMIT_WINDOW_MS = 60_000;
const WORKSPACE_LIMIT_CACHE_TTL_MS = 30_000;
const MAX_LIMIT_CACHE_ENTRIES = 5_000;
const SPEND_CAP_AUDIT_COOLDOWN_MS = 60_000;

export const SPEND_CAP_EXCEEDED_NOTICE =
  "Monthly AI spend cap reached for this workspace. Further AI responses are paused until the next billing cycle or until an owner raises the cap.";

export interface EffectiveAbuseLimits {
  ipRequestsPerMinute: number;
  sessionRequestsPerMinute: number;
  workspaceRequestsPerMinute: number;
  monthlySpendCapUsd: number;
  monthlySpendCapSource: "custom" | "plan_default";
}

export interface WorkspaceSpendStatus {
  currentSpendUsd: number;
  monthlySpendCapUsd: number;
  remainingUsd: number;
}

export interface WorkspaceAbuseControlsState {
  config: SelectWorkspaceAbuseConfig | null;
  effectiveLimits: EffectiveAbuseLimits;
  spend: WorkspaceSpendStatus;
}

export interface UpdateAbuseControlsPatch {
  monthlySpendCapUsd?: number | null;
  ipRequestsPerMinute?: number | null;
  sessionRequestsPerMinute?: number | null;
  workspaceRequestsPerMinute?: number | null;
}

interface CachedWorkspaceLimits {
  limits: EffectiveAbuseLimits;
  expiresAtMs: number;
}

const workspaceLimitCache = new Map<string, CachedWorkspaceLimits>();
const spendCapAuditCooldown = new Map<string, number>();

export function resetAbuseServiceCaches(): void {
  workspaceLimitCache.clear();
  spendCapAuditCooldown.clear();
}

export function invalidateWorkspaceAbuseLimitsCache(workspaceId: string): void {
  workspaceLimitCache.delete(workspaceId);
  spendCapAuditCooldown.delete(workspaceId);
}

export function secondsUntilNextUtcMonth(now: Date = new Date()): number {
  const nextUtcMonthStartMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth() + 1,
    1,
    0,
    0,
    0,
    0,
  );
  return Math.max(1, Math.ceil((nextUtcMonthStartMs - now.getTime()) / 1000));
}

export async function getWorkspaceMonthlySpendUsd(
  workspaceId: string,
  now: Date = new Date(),
): Promise<number> {
  const monthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  );

  const [agg] = await db
    .select({
      totalUsd: sql<number>`COALESCE(SUM(${aiCostEvent.estimatedCostUsd}::numeric), 0)::float8`,
    })
    .from(aiCostEvent)
    .where(
      and(
        eq(aiCostEvent.workspaceId, workspaceId),
        gte(aiCostEvent.createdAt, monthStart),
      ),
    );

  return Number((agg?.totalUsd ?? 0).toFixed(6));
}

function resolveEffectiveLimitsFromRow(
  configRow: SelectWorkspaceAbuseConfig | null,
  planDefaultCapUsd: number,
  planWorkspaceRpm: number,
): EffectiveAbuseLimits {
  const hasCustomCap =
    configRow?.monthlySpendCapUsd !== null &&
    configRow?.monthlySpendCapUsd !== undefined;

  return {
    ipRequestsPerMinute:
      configRow?.ipRequestsPerMinute ?? DEFAULT_IP_REQUESTS_PER_MINUTE,
    sessionRequestsPerMinute:
      configRow?.sessionRequestsPerMinute ??
      DEFAULT_SESSION_REQUESTS_PER_MINUTE,
    workspaceRequestsPerMinute:
      configRow?.workspaceRequestsPerMinute ?? planWorkspaceRpm,
    monthlySpendCapUsd: hasCustomCap
      ? Number(configRow.monthlySpendCapUsd)
      : planDefaultCapUsd,
    monthlySpendCapSource: hasCustomCap ? "custom" : "plan_default",
  };
}

function setCachedWorkspaceLimits(
  workspaceId: string,
  limits: EffectiveAbuseLimits,
  nowMs = Date.now(),
): void {
  workspaceLimitCache.delete(workspaceId);
  while (workspaceLimitCache.size >= MAX_LIMIT_CACHE_ENTRIES) {
    const oldestKey = workspaceLimitCache.keys().next().value;
    if (typeof oldestKey !== "string") {
      break;
    }
    workspaceLimitCache.delete(oldestKey);
  }
  workspaceLimitCache.set(workspaceId, {
    limits,
    expiresAtMs: nowMs + WORKSPACE_LIMIT_CACHE_TTL_MS,
  });
}

async function resolveCachedWorkspaceEffectiveLimits(
  workspaceId: string,
  nowMs = Date.now(),
): Promise<EffectiveAbuseLimits> {
  const cached = workspaceLimitCache.get(workspaceId);
  if (cached && cached.expiresAtMs > nowMs) {
    workspaceLimitCache.delete(workspaceId);
    workspaceLimitCache.set(workspaceId, cached);
    return cached.limits;
  }

  const [[configRow], entitlements] = await Promise.all([
    db
      .select()
      .from(workspaceAbuseConfig)
      .where(eq(workspaceAbuseConfig.workspaceId, workspaceId))
      .limit(1),
    resolveWorkspaceEntitlements(workspaceId),
  ]);

  const limits = resolveEffectiveLimitsFromRow(
    configRow ?? null,
    entitlements.limits.defaultMonthlySpendCapUsd,
    entitlements.limits.workspaceRequestsPerMinute,
  );

  setCachedWorkspaceLimits(workspaceId, limits, nowMs);

  return limits;
}

export async function getWorkspaceAbuseControls(
  workspaceId: string,
  now: Date = new Date(),
): Promise<WorkspaceAbuseControlsState> {
  const [[configRow], entitlements, currentSpendUsd] = await Promise.all([
    db
      .select()
      .from(workspaceAbuseConfig)
      .where(eq(workspaceAbuseConfig.workspaceId, workspaceId))
      .limit(1),
    resolveWorkspaceEntitlements(workspaceId),
    getWorkspaceMonthlySpendUsd(workspaceId, now),
  ]);

  const config = configRow ?? null;
  const effectiveLimits = resolveEffectiveLimitsFromRow(
    config,
    entitlements.limits.defaultMonthlySpendCapUsd,
    entitlements.limits.workspaceRequestsPerMinute,
  );

  setCachedWorkspaceLimits(workspaceId, effectiveLimits);

  return {
    config,
    effectiveLimits,
    spend: {
      currentSpendUsd,
      monthlySpendCapUsd: effectiveLimits.monthlySpendCapUsd,
      remainingUsd: Number(
        Math.max(
          0,
          effectiveLimits.monthlySpendCapUsd - currentSpendUsd,
        ).toFixed(6),
      ),
    },
  };
}

export async function updateWorkspaceAbuseControls(input: {
  workspaceId: string;
  actorId: string;
  patch: UpdateAbuseControlsPatch;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<WorkspaceAbuseControlsState> {
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(workspaceAbuseConfig)
      .where(eq(workspaceAbuseConfig.workspaceId, input.workspaceId))
      .limit(1);

    const nextValues = {
      workspaceId: input.workspaceId,
      monthlySpendCapUsd:
        input.patch.monthlySpendCapUsd !== undefined
          ? input.patch.monthlySpendCapUsd === null
            ? null
            : input.patch.monthlySpendCapUsd.toFixed(4)
          : (existing?.monthlySpendCapUsd ?? null),
      ipRequestsPerMinute:
        input.patch.ipRequestsPerMinute !== undefined
          ? input.patch.ipRequestsPerMinute
          : (existing?.ipRequestsPerMinute ?? null),
      sessionRequestsPerMinute:
        input.patch.sessionRequestsPerMinute !== undefined
          ? input.patch.sessionRequestsPerMinute
          : (existing?.sessionRequestsPerMinute ?? null),
      workspaceRequestsPerMinute:
        input.patch.workspaceRequestsPerMinute !== undefined
          ? input.patch.workspaceRequestsPerMinute
          : (existing?.workspaceRequestsPerMinute ?? null),
      updatedBy: input.actorId,
    };

    await tx
      .insert(workspaceAbuseConfig)
      .values(nextValues)
      .onConflictDoUpdate({
        target: [workspaceAbuseConfig.workspaceId],
        set: {
          monthlySpendCapUsd: nextValues.monthlySpendCapUsd,
          ipRequestsPerMinute: nextValues.ipRequestsPerMinute,
          sessionRequestsPerMinute: nextValues.sessionRequestsPerMinute,
          workspaceRequestsPerMinute: nextValues.workspaceRequestsPerMinute,
          updatedBy: input.actorId,
          updatedAt: new Date(),
        },
      });

    await recordAuditEvent(
      {
        workspaceId: input.workspaceId,
        actorType: "user",
        actorId: input.actorId,
        action: "workspace.abuse_controls_updated",
        resourceType: "workspace_abuse_config",
        resourceId: input.workspaceId,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        diff: {
          previous: existing
            ? {
                monthlySpendCapUsd: existing.monthlySpendCapUsd,
                ipRequestsPerMinute: existing.ipRequestsPerMinute,
                sessionRequestsPerMinute: existing.sessionRequestsPerMinute,
                workspaceRequestsPerMinute: existing.workspaceRequestsPerMinute,
              }
            : null,
          next: {
            monthlySpendCapUsd: nextValues.monthlySpendCapUsd,
            ipRequestsPerMinute: nextValues.ipRequestsPerMinute,
            sessionRequestsPerMinute: nextValues.sessionRequestsPerMinute,
            workspaceRequestsPerMinute: nextValues.workspaceRequestsPerMinute,
          },
        },
      },
      tx,
    );
  });

  invalidateWorkspaceAbuseLimitsCache(input.workspaceId);
  return getWorkspaceAbuseControls(input.workspaceId);
}

/**
 * Enforces only per-IP throttling before visitor/session auth completes so
 * unauthenticated callers cannot exhaust a workspace's shared bucket or lock
 * out another visitor's session via spoofed IDs.
 */
export async function enforceWorkspaceIpRateLimit(input: {
  workspaceId: string;
  clientIp: string | null;
  nowMs?: number;
}): Promise<Record<string, string>> {
  const ipKey = rateLimitIpKey(input.clientIp);
  if (!ipKey) {
    return {};
  }

  const effective = await resolveCachedWorkspaceEffectiveLimits(
    input.workspaceId,
    input.nowMs,
  );

  // Public chat limiters fail closed (the default): see RateLimitFailureMode.
  const outcome = await checkAndConsumeRateLimits(
    [
      {
        scope: "ip",
        key: `ws:${input.workspaceId}:ip:${ipKey}`,
        limit: effective.ipRequestsPerMinute,
        windowMs: RATE_LIMIT_WINDOW_MS,
      },
    ],
    input.nowMs,
  );

  if (!outcome.allowed && outcome.exceeded) {
    throwRateLimitExceeded(outcome.exceeded);
  }

  return outcome.headers;
}

/**
 * Enforces authenticated or IP-derived session (when resolvable) + shared workspace buckets.
 */
export async function enforceWorkspaceSessionAndQuotaRateLimits(input: {
  workspaceId: string;
  sessionKey: string | null;
  nowMs?: number;
}): Promise<Record<string, string>> {
  const effective = await resolveCachedWorkspaceEffectiveLimits(
    input.workspaceId,
    input.nowMs,
  );

  const specs: RateLimitBucketSpec[] = [];
  if (input.sessionKey) {
    specs.push({
      scope: "session",
      key: `ws:${input.workspaceId}:session:${input.sessionKey}`,
      limit: effective.sessionRequestsPerMinute,
      windowMs: RATE_LIMIT_WINDOW_MS,
    });
  }
  specs.push({
    scope: "workspace",
    key: `ws:${input.workspaceId}:workspace`,
    limit: effective.workspaceRequestsPerMinute,
    windowMs: RATE_LIMIT_WINDOW_MS,
  });

  const outcome = await checkAndConsumeRateLimits(specs, input.nowMs);

  if (!outcome.allowed && outcome.exceeded) {
    throwRateLimitExceeded(outcome.exceeded);
  }

  return outcome.headers;
}

export async function enforceWorkspaceRateLimits(input: {
  workspaceId: string;
  clientIp: string | null;
  sessionKey: string;
  nowMs?: number;
}): Promise<Record<string, string>> {
  const effective = await resolveCachedWorkspaceEffectiveLimits(
    input.workspaceId,
    input.nowMs,
  );

  const specs: RateLimitBucketSpec[] = [];
  const ipKey = rateLimitIpKey(input.clientIp);
  if (ipKey) {
    specs.push({
      scope: "ip",
      key: `ws:${input.workspaceId}:ip:${ipKey}`,
      limit: effective.ipRequestsPerMinute,
      windowMs: RATE_LIMIT_WINDOW_MS,
    });
  }
  specs.push(
    {
      scope: "session",
      key: `ws:${input.workspaceId}:session:${input.sessionKey}`,
      limit: effective.sessionRequestsPerMinute,
      windowMs: RATE_LIMIT_WINDOW_MS,
    },
    {
      scope: "workspace",
      key: `ws:${input.workspaceId}:workspace`,
      limit: effective.workspaceRequestsPerMinute,
      windowMs: RATE_LIMIT_WINDOW_MS,
    },
  );

  const outcome = await checkAndConsumeRateLimits(specs, input.nowMs);

  if (!outcome.allowed && outcome.exceeded) {
    throwRateLimitExceeded(outcome.exceeded);
  }

  return outcome.headers;
}

export function mergeRateLimitHeaders(
  first: Record<string, string>,
  second: Record<string, string>,
): Record<string, string> {
  if (Object.keys(first).length === 0) {
    return second;
  }
  if (Object.keys(second).length === 0) {
    return first;
  }
  const firstRem = Number(
    first["X-RateLimit-Remaining"] ?? Number.MAX_SAFE_INTEGER,
  );
  const secondRem = Number(
    second["X-RateLimit-Remaining"] ?? Number.MAX_SAFE_INTEGER,
  );
  return secondRem <= firstRem ? second : first;
}

export async function checkWorkspaceSpendCap(
  workspaceId: string,
  now: Date = new Date(),
) {
  const controls = await getWorkspaceAbuseControls(workspaceId, now);
  const allowed =
    controls.spend.currentSpendUsd <
    controls.effectiveLimits.monthlySpendCapUsd;

  return {
    allowed,
    currentSpendUsd: controls.spend.currentSpendUsd,
    monthlySpendCapUsd: controls.effectiveLimits.monthlySpendCapUsd,
    remainingUsd: controls.spend.remainingUsd,
    source: controls.effectiveLimits.monthlySpendCapSource,
  };
}

export async function assertWorkspaceSpendCap(input: {
  workspaceId: string;
  agentId?: string | null;
  channel: string;
  now?: Date;
}): Promise<void> {
  const now = input.now ?? new Date();
  const status = await checkWorkspaceSpendCap(input.workspaceId, now);

  if (status.allowed) {
    return;
  }

  const nowMs = now.getTime();
  const lastLoggedAt = spendCapAuditCooldown.get(input.workspaceId) ?? 0;
  if (nowMs - lastLoggedAt >= SPEND_CAP_AUDIT_COOLDOWN_MS) {
    spendCapAuditCooldown.delete(input.workspaceId);
    while (spendCapAuditCooldown.size >= MAX_LIMIT_CACHE_ENTRIES) {
      const oldestKey = spendCapAuditCooldown.keys().next().value;
      if (typeof oldestKey !== "string") {
        break;
      }
      spendCapAuditCooldown.delete(oldestKey);
    }
    spendCapAuditCooldown.set(input.workspaceId, nowMs);

    await recordAuditEvent({
      workspaceId: input.workspaceId,
      actorType: "system",
      action: "workspace.spend_cap_blocked",
      resourceType: "workspace_abuse_config",
      resourceId: input.workspaceId,
      diff: {
        agentId: input.agentId ?? null,
        channel: input.channel,
        currentSpendUsd: status.currentSpendUsd,
        monthlySpendCapUsd: status.monthlySpendCapUsd,
        source: status.source,
      },
    });
  }

  throw new HttpException(HttpStatusCode.TOO_MANY_REQUESTS, {
    code: "abuse.spend_cap_exceeded",
    message: SPEND_CAP_EXCEEDED_NOTICE,
    headers: {
      "Retry-After": String(secondsUntilNextUtcMonth(now)),
      "X-Spend-Cap-Exceeded": "true",
    },
  });
}
