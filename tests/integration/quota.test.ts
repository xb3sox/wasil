import { describe, expect, it } from "vitest";
import { HttpError } from "@/lib/server/http";
import { assertMessageQuota, chatQuotaViolation, currentPeriodStart } from "@/lib/server/usage";
import { PLANS } from "@/lib/plans";
import { db } from "@/lib/db";
import {
  authHeaders,
  buildRequest,
  callRoute,
  jsonOf,
  seedAgent,
  seedMembership,
  seedOrg,
  seedSessionFor,
  seedUser,
  uniq,
  uniqueIp,
} from "./helpers";

/**
 * ISSUE-031 integration suite — quota enforcement (real DB, no mocks).
 * Pins: src/lib/server/usage.ts:63-73 (assertMessageQuota → HttpError
 * QUOTA_EXCEEDED 429 with {used, limit}), :82-116 (chatQuotaViolation —
 * engine-level defense-in-depth: org suspension, trial expiry, plan cap,
 * per-agent monthly cap), :41-46 (usedMessages = Σ billableUnits of CHAT
 * UsageRecords within the Asia/Riyadh billing period).
 * QA-11 flake fix: seeded rows previously used `createdAt: new Date()` — a
 * run landing on a billing-month boundary could race the month rollover
 * between seeding and the assertion, silently moving the row outside the
 * period the aggregate reads. Seeding now derives createdAt from the SAME
 * period logic the app uses (currentPeriodStart + 3h), so the per-period
 * aggregate is stable regardless of run date.
 */

async function seedUsage(orgId: string, agentId: string | null, units: number, operation = "CHAT") {
  await db.usageRecord.create({
    data: {
      orgId,
      agentId,
      operation,
      billableUnits: units,
      inputTokens: 0,
      outputTokens: 0,
      providerCost: 0,
      createdAt: new Date(currentPeriodStart().getTime() + 3 * 3600 * 1000),
    },
  });
}

describe("assertMessageQuota (usage.ts:63) — plan cap → 429 QUOTA_EXCEEDED", () => {
  it("resolves while usage is below the TRIAL cap (100/month)", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    await seedUsage(org.id, null, PLANS.TRIAL.messagesPerMonth - 1);
    await expect(assertMessageQuota(org.id)).resolves.toBeUndefined();
  });

  it("throws HttpError 429 with QUOTA_EXCEEDED + {used, limit} at the cap", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const cap = PLANS.TRIAL.messagesPerMonth;
    await seedUsage(org.id, null, cap - 1);
    await seedUsage(org.id, null, 1);
    try {
      await assertMessageQuota(org.id);
      expect.unreachable("quota violation must throw");
    } catch (e) {
      const err = e as HttpError;
      expect(err).toBeInstanceOf(HttpError);
      expect(err.status).toBe(429);
      expect(err.code).toBe("QUOTA_EXCEEDED");
      expect(err.details).toEqual({ used: cap, limit: cap });
    }
  });

  it("only CHAT operations count against the message cap (usage.ts:42)", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    await seedUsage(org.id, null, 500, "EMBEDDING");
    await seedUsage(org.id, null, 500, "INGEST");
    await expect(assertMessageQuota(org.id)).resolves.toBeUndefined();
  });

  it("usage from a previous period does not count (usage.ts:41-42)", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    await db.usageRecord.create({
      data: {
        orgId: org.id,
        operation: "CHAT",
        billableUnits: PLANS.TRIAL.messagesPerMonth,
        // 92 days ago — guaranteed to fall before the current Riyadh period.
        createdAt: new Date(Date.now() - 92 * 24 * 3600 * 1000),
        inputTokens: 0,
        outputTokens: 0,
        providerCost: 0,
      },
    });
    await expect(assertMessageQuota(org.id)).resolves.toBeUndefined();
  });

  it("an unknown org → 404 NOT_FOUND (usage.ts:38)", async () => {
    try {
      await assertMessageQuota(uniq("no-org"));
      expect.unreachable("must throw");
    } catch (e) {
      expect((e as HttpError).status).toBe(404);
    }
  });
});

describe("chatQuotaViolation (usage.ts:82) — engine-level defense-in-depth", () => {
  it("returns null while everything is within entitlements", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const agent = await seedAgent(org.id);
    await seedUsage(org.id, agent.id, 10);
    await expect(chatQuotaViolation(org.id, agent.id)).resolves.toBeNull();
  });

  it("blocks a SUSPENDED org regardless of usage (usage.ts:89-92)", async () => {
    const org = await seedOrg({ plan: "GROWTH", suspendedAt: new Date() });
    const agent = await seedAgent(org.id);
    const violation = await chatQuotaViolation(org.id, agent.id);
    expect(violation).not.toBeNull();
    expect(violation?.message).toContain("معلّقة");
  });

  it("blocks an EXPIRED TRIAL (usage.ts:95-97)", async () => {
    const org = await seedOrg({ plan: "TRIAL", trialEndsAt: new Date(Date.now() - 1000) });
    const agent = await seedAgent(org.id);
    const violation = await chatQuotaViolation(org.id, agent.id);
    expect(violation).not.toBeNull();
    expect(violation?.message).toContain("الفترة التجريبية");
  });

  it("an expired trial does NOT trip for paid plans (trialEndsAt null)", async () => {
    const org = await seedOrg({ plan: "STARTER", trialEndsAt: new Date(Date.now() - 1000) });
    const agent = await seedAgent(org.id);
    await expect(chatQuotaViolation(org.id, agent.id)).resolves.toBeNull();
  });

  it("enforces the per-agent monthly cap on top of the org cap (usage.ts:101-114)", async () => {
    const org = await seedOrg({ plan: "GROWTH" }); // org cap 5000 — far away
    const agent = await seedAgent(org.id, { usageLimitMessages: 5 });
    await seedUsage(org.id, agent.id, 4);
    await expect(chatQuotaViolation(org.id, agent.id)).resolves.toBeNull();
    await seedUsage(org.id, agent.id, 1);
    const violation = await chatQuotaViolation(org.id, agent.id);
    expect(violation).not.toBeNull();
    expect(violation?.message).toContain("وكيل");
  });

  it("agents without a cap follow the org plan cap only (usage.ts:105-106)", async () => {
    const org = await seedOrg({ plan: "STARTER" });
    const agent = await seedAgent(org.id); // usageLimitMessages null
    await seedUsage(org.id, agent.id, PLANS.STARTER.messagesPerMonth);
    const violation = await chatQuotaViolation(org.id, agent.id);
    expect(violation).not.toBeNull();
  });
});

describe("suspension blocks dashboard access via requireAuth (guard.ts:74-76)", () => {
  it("a member of a suspended org gets 403 on guarded routes", async () => {
    const { GET: agentGET } = await import("@/app/api/agents/[id]/route");
    const org = await seedOrg({ plan: "STARTER", suspendedAt: new Date() });
    const user = await seedUser();
    await seedMembership(user.id, org.id, "OWNER");
    const token = await seedSessionFor(user.id);
    const agent = await seedAgent(org.id);

    const res = await callRoute(
      agentGET,
      buildRequest(`/api/agents/${agent.id}`),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: agent.id } },
    );
    expect(res.status).toBe(403);
    const body = await jsonOf<{ code: string; message: string }>(res);
    expect(body.code).toBe("FORBIDDEN");
    expect(body.message).toContain("معلّقة"); // platform-suspension message, not "Insufficient permissions"
  });
});
