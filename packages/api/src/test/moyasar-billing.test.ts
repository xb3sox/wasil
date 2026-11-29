import { defineEnv } from "envin";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { auth } from "@workspace/auth/server";
import { and, desc, eq, inArray } from "@workspace/db";
import {
  auditEvent,
  customer,
  order,
  organization,
  paymentAttempt,
  subscription,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { createMoyasarSimulator } from "./moyasar-simulator";

const SECRET = vi.hoisted(() => {
  const secret = "whsec_test_moyasar_0123456789";
  process.env.MOYASAR_SECRET_KEY = "sk_test_simulated";
  process.env.MOYASAR_WEBHOOK_SECRET = secret;
  return secret;
});

// Select Moyasar for this suite only; the app default stays Stripe.
vi.mock("@workspace/billing-web/server", async () => {
  const { strategy } = await import("@workspace/billing-web/moyasar");
  return { ...strategy };
});

// The SAR catalog is a later issue: give the suite its own server-side prices.
vi.mock("@workspace/billing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/billing")>();
  const base = { type: "flat", custom: false, hidden: false } as const;
  const variants: Record<string, unknown> = {
    "sar-month": {
      ...base,
      id: "sar-month",
      cost: 9_900,
      currency: "sar",
      model: "recurring",
      interval: "month",
    },
    "sar-once": {
      ...base,
      id: "sar-once",
      cost: 50_000,
      currency: "sar",
      model: "one-time",
    },
    "usd-month": {
      ...base,
      id: "usd-month",
      cost: 1_900,
      currency: "usd",
      model: "recurring",
      interval: "month",
    },
  };
  return {
    ...actual,
    findVariantById: (id: string) =>
      (variants[id] as ReturnType<typeof actual.findVariantById>) ??
      actual.findVariantById(id),
  };
});

const { appRouter } = await import("../index");
const { addInterval, strategy: moyasar } =
  await import("@workspace/billing-web/moyasar");
const { preset } = await import("@workspace/billing-web/moyasar/env");

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const userIds: string[] = [];
const orgIds: string[] = [];
const redirect = {
  success: `${ORIGIN}/billing/success`,
  cancel: `${ORIGIN}/billing/cancel`,
};

const sim = createMoyasarSimulator(globalThis.fetch);

interface Actor {
  id: string;
  cookie: string;
}

async function signIn(label: string, verified = true): Promise<Actor> {
  const email = `moyasar-${label}-${RUN_ID}@example.com`;
  const signUp = await auth.api.signUpEmail({
    body: { email, password: PASSWORD, name: label },
  });
  userIds.push(signUp.user.id);
  await db
    .update(user)
    .set({ emailVerified: true })
    .where(eq(user.id, signUp.user.id));
  const res = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!verified) {
    await db
      .update(user)
      .set({ emailVerified: false })
      .where(eq(user.id, signUp.user.id));
  }
  const cookie = res.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .filter((entry) => !entry?.includes("session_data"))
    .join("; ");
  return { id: signUp.user.id, cookie };
}

const call = (actor: Actor, path: string, body: unknown, method = "POST") =>
  appRouter.request(`${ORIGIN}${path}`, {
    method,
    headers: {
      cookie: actor.cookie,
      origin: ORIGIN,
      "content-type": "application/json",
    },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });

async function createOrg(owner: Actor, label: string) {
  const slug = `moy-${label}-${RUN_ID}`;
  const res = await call(owner, "/api/auth/organization/create", {
    name: slug,
    slug,
  });
  const { id } = (await res.json()) as { id: string };
  orgIds.push(id);
  return id;
}

const checkout = (actor: Actor, referenceId: string, body: object = {}) =>
  call(actor, "/api/billing/checkout", {
    variant: { id: "sar-month" },
    referenceId,
    redirect,
    ...body,
  });

/** Checkout through the API; returns the pending attempt row. */
async function startCheckout(
  actor: Actor,
  referenceId: string,
  variant?: string,
) {
  const res = await checkout(
    actor,
    referenceId,
    variant ? { variant: { id: variant } } : {},
  );
  expect(res.status).toBe(200);
  const [attempt] = await db
    .select()
    .from(paymentAttempt)
    .where(eq(paymentAttempt.referenceId, referenceId))
    .orderBy(desc(paymentAttempt.createdAt))
    .limit(1);
  expect(attempt?.providerInvoiceId).toBeTruthy();
  return attempt!;
}

const webhook = (
  paymentId: string,
  type = "payment_paid",
  secret: string | null = SECRET,
) =>
  appRouter.request(`${ORIGIN}/api/billing/webhook/moyasar`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id: crypto.randomUUID(),
      type,
      created_at: new Date().toISOString(),
      ...(secret === null ? {} : { secret_token: secret }),
      account_name: "test",
      live: false,
      // Body fields are untrusted: these must never be used.
      data: { id: paymentId, status: "paid", amount: 1, currency: "SAR" },
    }),
  });

const attemptById = async (id: string) =>
  (await db.select().from(paymentAttempt).where(eq(paymentAttempt.id, id)))[0]!;

const subscriptionsOf = async (referenceId: string) =>
  db
    .select({ sub: subscription })
    .from(subscription)
    .innerJoin(customer, eq(customer.id, subscription.customerId))
    .where(eq(customer.referenceId, referenceId))
    .then((rows) => rows.map((row) => row.sub));

const auditsOf = (workspaceId: string, action: string) =>
  db
    .select()
    .from(auditEvent)
    .where(
      and(
        eq(auditEvent.workspaceId, workspaceId),
        eq(auditEvent.action, action),
      ),
    );

let owner: Actor;
let otherOwner: Actor;
let orgA: string;
let orgB: string;

beforeAll(async () => {
  vi.stubGlobal("fetch", sim.fetch);
  owner = await signIn("owner");
  otherOwner = await signIn("other");
  orgA = await createOrg(owner, "a");
  orgB = await createOrg(otherOwner, "b");
}, 60_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  const refs = [...orgIds, ...userIds];
  if (refs.length) {
    await db
      .delete(paymentAttempt)
      .where(inArray(paymentAttempt.referenceId, refs));
    await db.delete(customer).where(inArray(customer.referenceId, refs));
  }
  if (orgIds.length) {
    await db.delete(organization).where(inArray(organization.id, orgIds));
  }
  if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
});

describe("moyasar provider config", () => {
  const parse = (env: Record<string, string>) =>
    defineEnv({ ...preset, skip: false, env });

  it("fails fast when selected without keys", () => {
    expect(() => parse({})).toThrow("Invalid environment variables");
    expect(() =>
      parse({
        MOYASAR_SECRET_KEY: "not-a-key",
        MOYASAR_WEBHOOK_SECRET: SECRET,
      }),
    ).toThrow("Invalid environment variables");
    expect(() =>
      parse({
        MOYASAR_SECRET_KEY: "sk_test_x",
        MOYASAR_WEBHOOK_SECRET: "short",
      }),
    ).toThrow("Invalid environment variables");
  });

  it("accepts test keys", () => {
    const env = parse({
      MOYASAR_SECRET_KEY: "sk_test_abc",
      MOYASAR_WEBHOOK_SECRET: SECRET,
    });
    expect(env.MOYASAR_SECRET_KEY).toBe("sk_test_abc");
  });
});

describe("moyasar checkout", () => {
  it("prices from server config, SAR halalas, tenant metadata, pending record", async () => {
    const before = sim.requests.length;
    const res = await checkout(owner, orgA, { amount: 1, currency: "USD" });
    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    expect(url).toMatch(/^https:\/\/checkout\.moyasar\.com\/invoices\//);

    const sent = sim.requests.slice(before);
    expect(sent).toHaveLength(1);
    const [req] = sent;
    expect(req!.method).toBe("POST");
    expect(req!.path).toBe("/invoices");
    expect(req!.authorization).toBe(
      `Basic ${Buffer.from("sk_test_simulated:").toString("base64")}`,
    );
    expect(req!.body).toMatchObject({
      amount: 9_900,
      currency: "SAR",
      success_url: redirect.success,
      back_url: redirect.cancel,
      metadata: { referenceId: orgA, variantId: "sar-month" },
    });
    expect(req!.body).not.toHaveProperty("callback_url");

    const [attempt] = await db
      .select()
      .from(paymentAttempt)
      .where(
        eq(
          paymentAttempt.id,
          (req!.body!.metadata as { attemptId: string }).attemptId,
        ),
      );
    expect(attempt).toMatchObject({
      provider: "moyasar",
      referenceId: orgA,
      amount: 9_900,
      currency: "SAR",
      interval: "month",
      status: "pending",
    });
    expect(attempt!.providerInvoiceId).toBeTruthy();
    expect(await auditsOf(orgA, "billing.checkout.created")).not.toHaveLength(
      0,
    );
  });

  it("refuses variants it cannot price in SAR, and discount codes", async () => {
    expect(
      (await checkout(owner, orgA, { variant: { id: "usd-month" } })).status,
    ).toBe(400);
    expect(
      (await checkout(owner, orgA, { variant: { id: "nope" } })).status,
    ).toBe(404);
    expect(
      (await checkout(owner, orgA, { discount: { code: "50OFF" } })).status,
    ).toBe(400);
  });

  it("keeps the verified-user and tenant gates", async () => {
    const unverified = await signIn("unverified", false);
    expect((await checkout(unverified, unverified.id)).status).toBe(403);
    // Not a member of org A.
    expect((await checkout(otherOwner, orgA)).status).toBe(403);
  });

  it("has no hosted portal and says so", async () => {
    const res = await call(
      owner,
      `/api/billing/portal?redirectUrl=${encodeURIComponent(redirect.success)}&referenceId=${orgA}`,
      undefined,
      "GET",
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: null });
  });
});

describe("moyasar webhook", () => {
  it("rejects a missing or wrong secret before calling Moyasar", async () => {
    const attempt = await startCheckout(owner, orgA);
    const payment = sim.pay(attempt.providerInvoiceId!);
    const before = sim.requests.length;
    expect((await webhook(payment.id, "payment_paid", null)).status).toBe(401);
    expect(
      (await webhook(payment.id, "payment_paid", `${SECRET}x`)).status,
    ).toBe(401);
    expect((await webhook(payment.id, "payment_paid", "")).status).toBe(401);
    expect(sim.requests.length).toBe(before);
    expect((await attemptById(attempt.id)).status).toBe("pending");
  });

  it("activates the period exactly once under duplicate deliveries", async () => {
    const referenceId = await createOrg(owner, "dup");
    const attempt = await startCheckout(owner, referenceId);
    const payment = sim.pay(attempt.providerInvoiceId!);

    // Concurrent deliveries: one applies, the others are answered 409 at
    // once (Moyasar retries) or see the applied state.
    const results = await Promise.all([
      webhook(payment.id),
      webhook(payment.id),
      webhook(payment.id),
    ]);
    for (const res of results) expect([200, 409]).toContain(res.status);
    expect(results.some((res) => res.status === 200)).toBe(true);
    // Retries land after the first delivery committed.
    expect((await webhook(payment.id)).status).toBe(200);
    expect((await webhook(payment.id)).status).toBe(200);

    const subs = await subscriptionsOf(referenceId);
    expect(subs).toHaveLength(1);
    expect(subs[0]).toMatchObject({
      status: "active",
      store: "moyasar",
      variantId: "sar-month",
    });
    const days =
      (subs[0]!.periodEndsAt.getTime() - subs[0]!.periodStartsAt.getTime()) /
      86_400_000;
    expect(days).toBeGreaterThanOrEqual(28);
    expect(days).toBeLessThanOrEqual(31);

    const row = await attemptById(attempt.id);
    expect(row).toMatchObject({
      status: "paid",
      providerPaymentId: payment.id,
      subscriptionId: subs[0]!.id,
    });
    expect(
      await auditsOf(referenceId, "billing.payment.confirmed"),
    ).toHaveLength(1);

    // A stale failure after payment never downgrades.
    sim.setPayment(payment.id, { status: "failed" });
    await webhook(payment.id, "payment_failed");
    expect((await attemptById(attempt.id)).status).toBe("paid");
  }, 30_000);

  it("never activates a payment that is already refunded (out of order)", async () => {
    const referenceId = await createOrg(owner, "ooo");
    const attempt = await startCheckout(owner, referenceId);
    const payment = sim.pay(attempt.providerInvoiceId!, { status: "refunded" });

    // payment_paid arrives late, after the refund: the re-fetch wins.
    expect((await webhook(payment.id, "payment_paid")).status).toBe(200);
    expect((await webhook(payment.id, "payment_refunded")).status).toBe(200);

    expect(await subscriptionsOf(referenceId)).toHaveLength(0);
    // Unpaid invoice: recorded, still payable, never activated.
    expect(await attemptById(attempt.id)).toMatchObject({
      status: "failed",
      failureReason: "refunded",
    });
    expect(
      await auditsOf(referenceId, "billing.payment.refunded"),
    ).toHaveLength(1);
  });

  it("a paid delivery paused before the lock cannot grant after a refund", async () => {
    const referenceId = await createOrg(owner, "race");
    const attempt = await startCheckout(owner, referenceId);
    const payment = sim.pay(attempt.providerInvoiceId!);

    // Delivery 1 reads "paid" for routing, then stalls before locking.
    const paused = sim.pauseNext(`/payments/${payment.id}`);
    const late = webhook(payment.id, "payment_paid");
    await paused.reached;

    // Meanwhile the payment is refunded and that delivery commits.
    sim.setPayment(payment.id, { status: "refunded", refunded: 9_900 });
    expect((await webhook(payment.id, "payment_refunded")).status).toBe(200);

    paused.release();
    expect((await late).status).toBe(200);
    expect(await subscriptionsOf(referenceId)).toHaveLength(0);
    expect((await attemptById(attempt.id)).status).toBe("failed");
  });

  it("answers 409 instead of waiting while another delivery holds the invoice", async () => {
    const referenceId = await createOrg(owner, "nowait");
    const attempt = await startCheckout(owner, referenceId);
    const payment = sim.pay(attempt.providerInvoiceId!);

    // Delivery 1 stalls on its re-fetch, i.e. while holding the row lock.
    const paused = sim.pauseNext(`/payments/${payment.id}`, 1);
    const first = webhook(payment.id);
    await paused.reached;
    expect((await webhook(payment.id)).status).toBe(409);

    paused.release();
    expect((await first).status).toBe(200);
    expect((await attemptById(attempt.id)).status).toBe("paid");
  });

  it("records a failed payment without changing the plan", async () => {
    const referenceId = await createOrg(owner, "fail");
    const attempt = await startCheckout(owner, referenceId);
    const payment = sim.pay(attempt.providerInvoiceId!, { status: "failed" });

    expect((await webhook(payment.id, "payment_failed")).status).toBe(200);
    expect((await attemptById(attempt.id)).status).toBe("failed");
    expect(await subscriptionsOf(referenceId)).toHaveLength(0);
    expect(await auditsOf(referenceId, "billing.payment.failed")).toHaveLength(
      1,
    );

    // The payer retries on the same invoice and succeeds.
    const retry = sim.pay(attempt.providerInvoiceId!);
    await webhook(retry.id);
    expect((await attemptById(attempt.id)).status).toBe("paid");
    expect(await subscriptionsOf(referenceId)).toHaveLength(1);
  });

  it.each([
    ["amount", { amount: 100 }],
    ["currency", { currency: "USD" }],
  ] as const)("rejects and audits a %s mismatch", async (reason, overrides) => {
    const referenceId = await createOrg(owner, `mm-${reason}`);
    const attempt = await startCheckout(owner, referenceId);
    const payment = sim.pay(attempt.providerInvoiceId!, overrides);

    expect((await webhook(payment.id)).status).toBe(200);
    expect(await attemptById(attempt.id)).toMatchObject({
      status: "rejected",
      failureReason: reason,
    });
    expect(await subscriptionsOf(referenceId)).toHaveLength(0);
    const audits = await auditsOf(referenceId, "billing.payment.rejected");
    expect(audits).toHaveLength(1);
    expect(audits[0]!.diff).toMatchObject({ reason });
  });

  it("a payment for org A can never activate org B", async () => {
    const attemptA = await startCheckout(owner, orgA);
    const attemptB = await startCheckout(otherOwner, orgB);

    // Tampered metadata pointing at B on A's invoice is rejected for A.
    const forged = sim.pay(attemptA.providerInvoiceId!, {
      metadata: {
        attemptId: attemptB.id,
        referenceId: orgB,
        variantId: "sar-month",
      },
    });
    await webhook(forged.id);
    expect((await attemptById(attemptA.id)).status).toBe("rejected");
    expect((await attemptById(attemptB.id)).status).toBe("pending");
    expect(await subscriptionsOf(orgB)).toHaveLength(0);
    expect(await auditsOf(orgA, "billing.payment.rejected")).not.toHaveLength(
      0,
    );

    // An honest payment of A's next invoice activates A only.
    const nextA = await startCheckout(owner, orgA);
    const paid = sim.pay(nextA.providerInvoiceId!);
    await webhook(paid.id);
    expect((await attemptById(nextA.id)).status).toBe("paid");
    expect(await subscriptionsOf(orgB)).toHaveLength(0);
    expect((await attemptById(attemptB.id)).status).toBe("pending");
  });

  it("ignores payments that are not ours", async () => {
    expect((await webhook(crypto.randomUUID())).status).toBe(200);
    const stray = sim.pay(
      (await startCheckout(owner, orgA)).providerInvoiceId!,
      { invoice_id: null },
    );
    expect((await webhook(stray.id)).status).toBe(200);
  });

  it("records a one-time purchase as an order", async () => {
    const referenceId = await createOrg(owner, "once");
    const attempt = await startCheckout(owner, referenceId, "sar-once");
    expect(attempt.interval).toBeNull();
    const payment = sim.pay(attempt.providerInvoiceId!);
    await webhook(payment.id);
    await webhook(payment.id);

    const orders = await db
      .select({ o: order })
      .from(order)
      .innerJoin(customer, eq(customer.id, order.customerId))
      .where(eq(customer.referenceId, referenceId));
    expect(orders).toHaveLength(1);
    expect(orders[0]!.o).toMatchObject({
      externalId: payment.id,
      status: "succeeded",
      store: "moyasar",
    });
    expect(await subscriptionsOf(referenceId)).toHaveLength(0);
  });

  it("lets a later payment pay an invoice after an earlier one was voided", async () => {
    const referenceId = await createOrg(owner, "multi");
    const attempt = await startCheckout(owner, referenceId);
    const voided = sim.pay(attempt.providerInvoiceId!, { status: "voided" });
    await webhook(voided.id, "payment_voided");
    await webhook(voided.id, "payment_voided");
    expect(await auditsOf(referenceId, "billing.payment.voided")).toHaveLength(
      1,
    );

    const paid = sim.pay(attempt.providerInvoiceId!);
    await webhook(paid.id);
    expect(await attemptById(attempt.id)).toMatchObject({
      status: "paid",
      providerPaymentId: paid.id,
    });
    // The earlier payment's late events no longer touch the paid invoice.
    await webhook(voided.id, "payment_voided");
    expect((await attemptById(attempt.id)).status).toBe("paid");
    expect(await subscriptionsOf(referenceId)).toHaveLength(1);
  });

  it("records a refund of the paying payment once; partial refunds never grant", async () => {
    const referenceId = await createOrg(owner, "refund");
    const attempt = await startCheckout(owner, referenceId);
    const payment = sim.pay(attempt.providerInvoiceId!);
    await webhook(payment.id);
    sim.setPayment(payment.id, { status: "refunded", refunded: 9_900 });
    await webhook(payment.id, "payment_refunded");
    await webhook(payment.id, "payment_refunded");
    expect((await attemptById(attempt.id)).status).toBe("refunded");
    expect(
      await auditsOf(referenceId, "billing.payment.refunded"),
    ).toHaveLength(1);

    const partialRef = await createOrg(owner, "partial");
    const partial = await startCheckout(owner, partialRef);
    const p = sim.pay(partial.providerInvoiceId!, { refunded: 100 });
    await webhook(p.id);
    expect(await subscriptionsOf(partialRef)).toHaveLength(0);
  });

  it("does not treat a captured (manual-capture) payment as paid", async () => {
    const referenceId = await createOrg(owner, "capture");
    const attempt = await startCheckout(owner, referenceId);
    const payment = sim.pay(attempt.providerInvoiceId!, { status: "captured" });
    // A paid event whose re-fetch says captured must not grant.
    await webhook(payment.id, "payment_paid");
    expect((await attemptById(attempt.id)).status).toBe("pending");
    expect(await subscriptionsOf(referenceId)).toHaveLength(0);
  });

  it("never grants when the refunded amount is missing", async () => {
    const referenceId = await createOrg(owner, "norefund");
    const attempt = await startCheckout(owner, referenceId);
    const payment = sim.pay(attempt.providerInvoiceId!, {
      refunded: undefined,
    });
    await webhook(payment.id);
    expect((await attemptById(attempt.id)).status).toBe("pending");
  });

  it("rolls the activation back when the audit write fails", async () => {
    const referenceId = await createOrg(owner, "auditfail");
    const attempt = await startCheckout(owner, referenceId);
    const payment = sim.pay(attempt.providerInvoiceId!);
    const request = () =>
      new Request(`${ORIGIN}/api/billing/webhook/moyasar`, {
        method: "POST",
        body: JSON.stringify({
          id: crypto.randomUUID(),
          type: "payment_paid",
          secret_token: SECRET,
          data: { id: payment.id },
        }),
      });

    await expect(
      moyasar.webhookHandler(request(), {
        onPaymentEvent: () => {
          throw new Error("audit store down");
        },
      }),
    ).rejects.toThrow("audit store down");
    expect((await attemptById(attempt.id)).status).toBe("pending");
    expect(await subscriptionsOf(referenceId)).toHaveLength(0);

    // Moyasar's retry then lands normally.
    expect((await webhook(payment.id)).status).toBe(200);
    expect((await attemptById(attempt.id)).status).toBe("paid");
    expect(
      await auditsOf(referenceId, "billing.payment.confirmed"),
    ).toHaveLength(1);
  });

  it("answers webhook verification without touching any payment", async () => {
    const before = sim.requests.length;
    const res = await appRouter.request(
      `${ORIGIN}/api/billing/webhook/moyasar`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: crypto.randomUUID(),
          type: "webhook_verification",
          data: { verification_code: "123456" },
        }),
      },
    );
    expect(res.status).toBe(200);
    expect(sim.requests.length).toBe(before);
  });
});

describe("moyasar period arithmetic", () => {
  it.each([
    ["2025-01-31T10:00:00Z", "month", "2025-02-28T10:00:00.000Z"],
    ["2024-01-31T10:00:00Z", "month", "2024-02-29T10:00:00.000Z"],
    ["2025-03-15T00:00:00Z", "month", "2025-04-15T00:00:00.000Z"],
    ["2025-12-31T00:00:00Z", "month", "2026-01-31T00:00:00.000Z"],
    ["2024-02-29T00:00:00Z", "year", "2025-02-28T00:00:00.000Z"],
    ["2025-01-01T00:00:00Z", "week", "2025-01-08T00:00:00.000Z"],
    ["2025-01-31T00:00:00Z", "day", "2025-02-01T00:00:00.000Z"],
  ])("%s + 1 %s = %s", (start, interval, end) => {
    expect(addInterval(new Date(start), interval).toISOString()).toBe(end);
  });
});
