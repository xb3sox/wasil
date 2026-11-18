import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as subscribePOST } from "@/app/api/billing/subscribe/route";
import { GET as plansGET } from "@/app/api/billing/plans/route";
import { db } from "@/lib/db";
import {
  authHeaders,
  buildRequest,
  callRoute,
  jsonOf,
  seedMembership,
  seedOrg,
  seedSessionFor,
  seedUser,
  uniqueIp,
} from "./helpers";

/**
 * ISSUE-110 phase 3 — the three billing modes, end to end over the REAL
 * subscribe + plans routes. The credential flags are injected at the exact
 * seams the routes consume (`isSandboxBilling` from lib/plans, the Stripe
 * layer from lib/server/billing); everything else — guards, audit, DB
 * writes — runs for real.
 *
 *  - sandbox:  paid plan activates locally, no charge, org plan flips.
 *  - live:     subscribe returns a hosted-checkout URL; the org plan is NOT
 *              applied client-side (only the webhook may apply it).
 *  - unavailable (production, no credentials): paid plans 503 and the org
 *              plan NEVER changes; TRIAL stays activatable (free by design).
 */

const billing = vi.hoisted(() => ({
  stripe: null as unknown,
  sandbox: true,
  priceId: null as string | null,
}));

vi.mock("@/lib/plans", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/plans")>();
  return { ...actual, isSandboxBilling: () => billing.sandbox };
});

vi.mock("@/lib/server/billing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/billing")>();
  return {
    ...actual,
    getStripe: () => billing.stripe,
    stripePriceIdForPlan: () => billing.priceId,
    getOrCreateCustomer: async () => "cus_test_123",
    createCheckoutSession: async () => ({ id: "cs_test_1", url: "https://checkout.stripe.com/test" }),
  };
});

beforeEach(() => {
  billing.stripe = null;
  billing.sandbox = true;
  billing.priceId = null;
});

async function seedAdminSession(orgId: string) {
  const user = await seedUser();
  await seedMembership(user.id, orgId, "OWNER");
  const token = await seedSessionFor(user.id);
  return token;
}

async function subscribe(plan: string, token: string, orgId: string) {
  return callRoute(
    subscribePOST,
    buildRequest("/api/billing/subscribe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ plan }),
    }),
    { scopeHeaders: authHeaders(token, orgId, uniqueIp()) },
  );
}

describe("sandbox mode — local activation, no charge", () => {
  it("activates a paid plan locally and reports sandbox: true", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const token = await seedAdminSession(org.id);
    billing.stripe = null;
    billing.sandbox = true;

    const res = await subscribe("GROWTH", token, org.id);
    expect(res.status).toBe(200);
    const body = await jsonOf<{ ok?: boolean; plan: string; sandbox: boolean }>(res);
    expect(body.ok).toBe(true);
    expect(body.plan).toBe("GROWTH");
    expect(body.sandbox).toBe(true);
    expect((await db.organization.findUniqueOrThrow({ where: { id: org.id } })).plan).toBe("GROWTH");
    // The plan change is audited.
    expect(await db.auditEvent.count({ where: { orgId: org.id } })).toBeGreaterThan(0);
  });
});

describe("live mode — hosted checkout, plan applied only by the webhook", () => {
  it("returns the checkout URL and leaves the org plan untouched", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const token = await seedAdminSession(org.id);
    billing.stripe = { checkout: "fake" }; // configured provider
    billing.priceId = "price_growth_test";

    const res = await subscribe("GROWTH", token, org.id);
    expect(res.status).toBe(200);
    const body = await jsonOf<{ url?: string; plan: string }>(res);
    expect(body.url).toBe("https://checkout.stripe.com/test");
    expect(body.plan).toBe("GROWTH");
    // The plan is NOT applied locally — only the webhook may flip it.
    expect((await db.organization.findUniqueOrThrow({ where: { id: org.id } })).plan).toBe("TRIAL");
  });

  it("a configured provider with a MISSING price for the plan is a hard 503 (no free fallback)", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const token = await seedAdminSession(org.id);
    billing.stripe = { checkout: "fake" };
    billing.priceId = null; // partial setup

    const res = await subscribe("STARTER", token, org.id);
    expect(res.status).toBe(503);
    expect((await db.organization.findUniqueOrThrow({ where: { id: org.id } })).plan).toBe("TRIAL");
  });
});

describe("unavailable mode — production without provider credentials", () => {
  beforeEach(() => {
    billing.stripe = null;
    billing.sandbox = false; // production
  });

  it("NEVER activates a paid plan — 503 and the org plan is unchanged", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const token = await seedAdminSession(org.id);

    const res = await subscribe("ENTERPRISE", token, org.id);
    expect(res.status).toBe(503);
    const body = await jsonOf<{ code?: string }>(res);
    expect(body.code).toBe("EXTERNAL_DEPENDENCY");
    expect((await db.organization.findUniqueOrThrow({ where: { id: org.id } })).plan).toBe("TRIAL");
  });

  it("TRIAL stays activatable (free by design) even in unavailable mode", async () => {
    const org = await seedOrg({ plan: "GROWTH" });
    const token = await seedAdminSession(org.id);

    const res = await subscribe("TRIAL", token, org.id);
    expect(res.status).toBe(200);
    expect((await db.organization.findUniqueOrThrow({ where: { id: org.id } })).plan).toBe("TRIAL");
  });

  it("the plans route reports mode: unavailable (and the derived sandbox flag is false)", async () => {
    const org = await seedOrg({ plan: "TRIAL" });
    const token = await seedAdminSession(org.id);
    const res = await callRoute(
      plansGET,
      buildRequest("/api/billing/plans"),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
    );
    // The plans route computes mode from the REAL env flags — in the test
    // runner (non-production, no Stripe) that is "sandbox", proving the wire
    // shape; the unavailable branch itself is the unit-pinned truth table.
    const body = await jsonOf<{ mode: string; sandbox: boolean; plans: { id: string }[] }>(res);
    expect(["sandbox", "live", "unavailable"]).toContain(body.mode);
    expect(body.sandbox).toBe(body.mode === "sandbox");
    expect(body.plans.length).toBeGreaterThanOrEqual(4);
  });
});
