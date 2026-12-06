import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { auth } from "@workspace/auth/server";
import { and, asc, desc, eq, inArray, sql } from "@workspace/db";
import {
  customer,
  organization,
  paymentAttempt,
  paymentEvent,
  subscription,
  taxInvoice,
  taxInvoiceCounter,
  taxInvoiceLine,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { createMoyasarSimulator } from "./moyasar-simulator";

import type { BillingPaymentEvent } from "@workspace/billing-web/server";
import type { SelectPaymentEvent } from "@workspace/db/schema";

/**
 * Tax invoices (ZATCA phase 1 format) issued from the Moyasar settlement
 * path. Each run uses its own seller VAT number, so its invoice sequence
 * starts at 1 and is not shared with other suites on the same database.
 * Invoice rows are append-only (DB trigger), so this suite cannot and does
 * not delete them; they carry run-unique ids.
 */
const { SECRET, SELLER_VAT } = vi.hoisted(() => {
  const digits = Array.from({ length: 13 }, () =>
    Math.floor(Math.random() * 10),
  ).join("");
  const vat = `3${digits}3`;
  const secret = "whsec_test_moyasar_0123456789";
  process.env.MOYASAR_SECRET_KEY = "sk_test_simulated";
  process.env.MOYASAR_WEBHOOK_SECRET = secret;
  process.env.ZATCA_SELLER_NAME_AR = "شركة واصل للتقنية";
  process.env.ZATCA_SELLER_NAME_EN = "Wasil Technology Co.";
  process.env.ZATCA_SELLER_VAT_NUMBER = vat;
  process.env.ZATCA_SELLER_ADDRESS_LINE_1 = "طريق الملك فهد، حي العليا";
  process.env.ZATCA_SELLER_CITY = "الرياض";
  process.env.ZATCA_SELLER_POSTAL_CODE = "12214";
  process.env.ZATCA_INVOICE_PREFIX = "TST";
  return { SECRET: secret, SELLER_VAT: vat };
});

vi.mock("@workspace/billing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/billing")>();
  const premium = actual.config.plans
    .find((plan) => plan.id === "starter")!
    .variants.find((v) => v.model === "recurring" && v.interval === "month")!;
  const variant = {
    ...premium,
    cost: 9_900,
    currency: "sar",
  };
  return {
    ...actual,
    // Paid checkout ships off; the suite's price is the charged total.
    PAID_CHECKOUT_ENABLED: true,
    addVat: (cost: number) => cost,
    findVariantById: (id: string) =>
      id === premium.id
        ? (variant as ReturnType<typeof actual.findVariantById>)
        : actual.findVariantById(id),
  };
});

const { appRouter } = await import("../index");
const { runBillingReconciliation } =
  await import("../modules/billing/reconcile");
const { allocateInvoiceNumber, issueTaxInvoice, qrTimestamp } =
  await import("../modules/billing/zatca/invoice");
const { getSellerProfile } = await import("../modules/billing/zatca/seller");
const { decodeTlvBase64 } = await import("../modules/billing/zatca/tlv");
const { config: billingConfig } = await import("@workspace/billing");
const PREMIUM = billingConfig.plans
  .find((plan) => plan.id === "starter")!
  .variants.find((v) => v.model === "recurring" && v.interval === "month")!.id;

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const userIds: string[] = [];
const orgIds: string[] = [];
/** Ledger references that are not orgs (direct numbering tests). */
const extraRefs: string[] = [];
const sim = createMoyasarSimulator(globalThis.fetch);

interface Actor {
  id: string;
  cookie: string;
}

async function signIn(label: string, role?: "admin"): Promise<Actor> {
  const email = `zatca-${label}-${RUN_ID}@example.com`;
  const signUp = await auth.api.signUpEmail({
    body: { email, password: PASSWORD, name: label },
  });
  userIds.push(signUp.user.id);
  await db
    .update(user)
    .set({ emailVerified: true, ...(role ? { role } : {}) })
    .where(eq(user.id, signUp.user.id));
  const res = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  const cookie = res.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .filter((entry) => !entry?.includes("session_data"))
    .join("; ");
  return { id: signUp.user.id, cookie };
}

const call = (actor: Actor | null, path: string, body?: unknown) =>
  appRouter.request(`${ORIGIN}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(actor ? { cookie: actor.cookie } : {}),
      origin: ORIGIN,
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function createOrg(owner: Actor, label: string) {
  const slug = `zatca-${label}-${RUN_ID}`;
  const res = await call(owner, "/api/auth/organization/create", {
    name: `Org ${label}`,
    slug,
  });
  const { id } = (await res.json()) as { id: string };
  orgIds.push(id);
  return id;
}

async function startCheckout(actor: Actor, referenceId: string) {
  const res = await call(actor, "/api/billing/checkout", {
    variant: { id: PREMIUM },
    referenceId,
    redirect: {
      success: `${ORIGIN}/billing/success`,
      cancel: `${ORIGIN}/billing/cancel`,
    },
  });
  expect(res.status).toBe(200);
  const [attempt] = await db
    .select()
    .from(paymentAttempt)
    .where(eq(paymentAttempt.referenceId, referenceId))
    .orderBy(desc(paymentAttempt.createdAt))
    .limit(1);
  return attempt!;
}

const webhook = (paymentId: string, type = "payment_paid") =>
  appRouter.request(`${ORIGIN}/api/billing/webhook/moyasar`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      id: crypto.randomUUID(),
      type,
      created_at: new Date().toISOString(),
      secret_token: SECRET,
      account_name: "test",
      live: false,
      data: { id: paymentId, status: "paid", amount: 1, currency: "SAR" },
    }),
  });

const reconcile = (referenceIds: string[]) =>
  runBillingReconciliation({
    referenceIds,
    pendingAfterMs: 0,
    now: () => new Date(Date.now() + 60_000),
  });

const invoicesOf = (referenceId: string) =>
  db
    .select()
    .from(taxInvoice)
    .where(eq(taxInvoice.referenceId, referenceId))
    .orderBy(asc(taxInvoice.sequenceNumber));

const subscriptionsOf = (referenceId: string) =>
  db
    .select({ id: subscription.id })
    .from(subscription)
    .innerJoin(customer, eq(customer.id, subscription.customerId))
    .where(eq(customer.referenceId, referenceId));

const sellerSequences = async () =>
  (
    await db
      .select({ n: taxInvoice.sequenceNumber })
      .from(taxInvoice)
      .where(eq(taxInvoice.sellerVatNumber, SELLER_VAT))
      .orderBy(asc(taxInvoice.sequenceNumber))
  ).map((row) => row.n);

const counterValue = async (vat = SELLER_VAT) =>
  (
    await db
      .select({ n: taxInvoiceCounter.lastNumber })
      .from(taxInvoiceCounter)
      .where(eq(taxInvoiceCounter.sellerVatNumber, vat))
  )[0]?.n ?? 0;

/** A confirmed ledger row written directly (no provider), for the numbering tests. */
const fakeConfirmed = async (referenceId: string, amount: number) => {
  if (!extraRefs.includes(referenceId)) extraRefs.push(referenceId);
  const [row] = await db
    .insert(paymentEvent)
    .values({
      provider: "moyasar",
      referenceId,
      attemptId: `att-${crypto.randomUUID()}`,
      providerPaymentId: `pay-${crypto.randomUUID()}`,
      type: "confirmed",
      amount,
      currency: "SAR",
      periodEffect: "granted",
      occurredAt: new Date(),
    })
    .returning();
  return row!;
};

const eventOf = (row: SelectPaymentEvent): BillingPaymentEvent => ({
  type: "payment.confirmed",
  provider: "moyasar" as BillingPaymentEvent["provider"],
  eventId: row.id,
  referenceId: row.referenceId,
  attemptId: row.attemptId,
  paymentId: row.providerPaymentId,
  variantId: PREMIUM,
  amount: row.amount,
  currency: row.currency,
});

let owner: Actor;
let admin: Actor;
let member: Actor;
let otherOwner: Actor;
let orgA: string;
let orgB: string;

beforeAll(async () => {
  vi.stubGlobal("fetch", sim.fetch);
  owner = await signIn("owner");
  admin = await signIn("admin");
  member = await signIn("member");
  otherOwner = await signIn("other");
  orgA = await createOrg(owner, "a");
  orgB = await createOrg(otherOwner, "b");
  await auth.api.addMember({
    body: { userId: admin.id, organizationId: orgA, role: "admin" },
  });
  await auth.api.addMember({
    body: { userId: member.id, organizationId: orgA, role: "member" },
  });
}, 60_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  // Invoices are append-only and stay; everything else this run made goes.
  const refs = [...orgIds, ...userIds, ...extraRefs];
  if (refs.length) {
    await db
      .delete(paymentAttempt)
      .where(inArray(paymentAttempt.referenceId, refs));
    await db
      .delete(paymentEvent)
      .where(inArray(paymentEvent.referenceId, refs));
    await db.delete(customer).where(inArray(customer.referenceId, refs));
  }
  if (orgIds.length) {
    await db.delete(organization).where(inArray(organization.id, orgIds));
  }
  if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
});

describe("tax invoice issuance", () => {
  it("is enabled by the complete seller profile of this suite", () => {
    expect(getSellerProfile().enabled).toBe(true);
  });

  it("issues exactly one invoice per confirmed payment, in the ledger's transaction", async () => {
    const attempt = await startCheckout(owner, orgA);
    const payment = sim.pay(attempt.providerInvoiceId!);
    expect((await webhook(payment.id)).status).toBe(200);
    // Duplicate deliveries, one after another and at once.
    expect((await webhook(payment.id)).status).toBe(200);
    const again = await Promise.all([webhook(payment.id), webhook(payment.id)]);
    for (const res of again) expect([200, 409]).toContain(res.status);

    const invoices = await invoicesOf(orgA);
    expect(invoices).toHaveLength(1);
    const [invoice] = invoices;
    const [ledger] = await db
      .select()
      .from(paymentEvent)
      .where(
        and(
          eq(paymentEvent.providerPaymentId, payment.id),
          eq(paymentEvent.type, "confirmed"),
        ),
      );
    expect(invoice).toMatchObject({
      sourcePaymentEventId: ledger!.id,
      providerPaymentId: payment.id,
      attemptId: attempt.id,
      sellerVatNumber: SELLER_VAT,
      invoiceType: "simplified",
      status: "issued",
      currency: "SAR",
      total: 9_900,
      subtotal: 8_609,
      vatAmount: 1_291,
      vatRateBasisPoints: 1500,
      buyerName: "Org a",
      seller: {
        legalNameAr: "شركة واصل للتقنية",
        legalNameEn: "Wasil Technology Co.",
        vatNumber: SELLER_VAT,
        crNumber: null,
        addressLines: ["طريق الملك فهد، حي العليا", "الرياض 12214"],
      },
    });
    expect(invoice!.invoiceNumber).toBe(
      `TST-${String(invoice!.sequenceNumber).padStart(6, "0")}`,
    );
    expect(invoice!.issuedAt.getUTCMilliseconds()).toBe(0);

    expect(decodeTlvBase64(invoice!.qrBase64)).toEqual([
      { tag: 1, value: "شركة واصل للتقنية" },
      { tag: 2, value: SELLER_VAT },
      { tag: 3, value: qrTimestamp(invoice!.issuedAt) },
      { tag: 4, value: "99.00" },
      { tag: 5, value: "12.91" },
    ]);

    const lines = await db
      .select()
      .from(taxInvoiceLine)
      .where(eq(taxInvoiceLine.invoiceId, invoice!.id));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      lineNumber: 1,
      quantity: 1,
      unitPrice: 8_609,
      lineNet: 8_609,
      vatAmount: 1_291,
      lineTotal: 9_900,
    });
    expect(lines[0]!.descriptionAr).toMatch(/[؀-ۿ]/);
    expect(lines[0]!.descriptionEn).toMatch(/monthly/);
  });

  it("issues one invoice when the first event seen is already refunded, none for the refund", async () => {
    const referenceId = await createOrg(owner, "ooo");
    const attempt = await startCheckout(owner, referenceId);
    const payment = sim.pay(attempt.providerInvoiceId!);
    sim.refund(payment.id, 9_900);
    // The refunded webhook arrives first; the late payment_paid after it.
    expect((await webhook(payment.id, "payment_refunded")).status).toBe(200);
    expect((await webhook(payment.id)).status).toBe(200);
    const invoices = await invoicesOf(referenceId);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]!.total).toBe(9_900);
  });

  it("webhook and reconciliation racing settle one invoice", async () => {
    const referenceId = await createOrg(owner, "race");
    const attempt = await startCheckout(owner, referenceId);
    const payment = sim.pay(attempt.providerInvoiceId!);
    const [hook, job] = await Promise.all([
      webhook(payment.id),
      reconcile([referenceId]),
    ]);
    expect([200, 409]).toContain(hook.status);
    expect(job.errors).toBe(0);
    // Moyasar retries the webhook; the job runs again later.
    expect((await webhook(payment.id)).status).toBe(200);
    await db
      .update(paymentAttempt)
      .set({ nextReconcileAt: null })
      .where(eq(paymentAttempt.referenceId, referenceId));
    await reconcile([referenceId]);
    expect(await invoicesOf(referenceId)).toHaveLength(1);
  });

  it("a missed webhook gets its invoice from reconciliation", async () => {
    const referenceId = await createOrg(owner, "missed");
    const attempt = await startCheckout(owner, referenceId);
    sim.pay(attempt.providerInvoiceId!);
    expect((await reconcile([referenceId])).errors).toBe(0);
    expect(await invoicesOf(referenceId)).toHaveLength(1);
  });

  it("writes nothing when the seller profile is incomplete", async () => {
    const referenceId = `ref-off-${RUN_ID}`;
    const row = await fakeConfirmed(referenceId, 1_000);
    const before = await counterValue();
    const result = await db.transaction((tx) =>
      issueTaxInvoice(eventOf(row), tx, {
        seller: { enabled: false, problems: ["ZATCA_SELLER_VAT_NUMBER"] },
      }),
    );
    expect(result).toBeNull();
    expect(await invoicesOf(referenceId)).toHaveLength(0);
    expect(await counterValue()).toBe(before);
    await db.delete(paymentEvent).where(eq(paymentEvent.id, row.id));
  });

  it("is idempotent on the payment event id", async () => {
    const referenceId = `ref-idem-${RUN_ID}`;
    const row = await fakeConfirmed(referenceId, 500);
    const first = await db.transaction((tx) =>
      issueTaxInvoice(eventOf(row), tx),
    );
    const before = await counterValue();
    const second = await db.transaction((tx) =>
      issueTaxInvoice(eventOf(row), tx),
    );
    expect(second!.id).toBe(first!.id);
    // A repeat never takes a number.
    expect(await counterValue()).toBe(before);
    expect(await invoicesOf(referenceId)).toHaveLength(1);
  });
});

describe("invoice numbering", () => {
  it("many parallel issuers: no gaps, no duplicates, time follows number", async () => {
    const referenceId = `ref-par-${RUN_ID}`;
    const rows = await Promise.all(
      Array.from({ length: 24 }, (_, i) => fakeConfirmed(referenceId, 100 + i)),
    );
    const before = await sellerSequences();
    const issued = await Promise.all(
      rows.map((row) =>
        db.transaction((tx) => issueTaxInvoice(eventOf(row), tx)),
      ),
    );
    expect(new Set(issued.map((i) => i!.sequenceNumber)).size).toBe(24);

    const all = await sellerSequences();
    expect(all).toEqual(Array.from({ length: all.length }, (_, i) => i + 1));
    expect(all.length).toBe(before.length + 24);
    expect(await counterValue()).toBe(all.length);

    const ordered = await db
      .select({ n: taxInvoice.sequenceNumber, at: taxInvoice.issuedAt })
      .from(taxInvoice)
      .where(eq(taxInvoice.sellerVatNumber, SELLER_VAT))
      .orderBy(asc(taxInvoice.sequenceNumber));
    for (let i = 1; i < ordered.length; i += 1) {
      expect(ordered[i]!.at.getTime()).toBeGreaterThanOrEqual(
        ordered[i - 1]!.at.getTime(),
      );
    }
  });

  it("a rolled-back issuance does not consume a number", async () => {
    const referenceId = `ref-rb-${RUN_ID}`;
    const before = await counterValue();
    const failing = await fakeConfirmed(referenceId, 300);
    await expect(
      db.transaction(async (tx) => {
        const invoice = await issueTaxInvoice(eventOf(failing), tx);
        expect(invoice!.sequenceNumber).toBe(before + 1);
        throw new Error("simulated failure after the invoice insert");
      }),
    ).rejects.toThrow(/simulated failure/);
    // A failure right after the number is taken, before any insert.
    await expect(
      db.transaction(async (tx) => {
        await allocateInvoiceNumber(tx, SELLER_VAT);
        throw new Error("simulated failure before the insert");
      }),
    ).rejects.toThrow(/before the insert/);
    expect(await counterValue()).toBe(before);
    expect(await invoicesOf(referenceId)).toHaveLength(0);

    const next = await db.transaction((tx) =>
      issueTaxInvoice(eventOf(failing), tx),
    );
    expect(next!.sequenceNumber).toBe(before + 1);
    const all = await sellerSequences();
    expect(all).toEqual(Array.from({ length: all.length }, (_, i) => i + 1));
  });
});

describe("settlement atomicity", () => {
  it("a failed invoice write rolls the payment back; the retry settles both", async () => {
    const referenceId = await createOrg(owner, "atomic");
    const attempt = await startCheckout(owner, referenceId);
    const payment = sim.pay(attempt.providerInvoiceId!);

    // Make the next invoice number collide: a row already holds it.
    const next = (await counterValue()) + 1;
    await db.insert(taxInvoice).values({
      referenceId: `ref-blocker-${RUN_ID}`,
      sellerVatNumber: SELLER_VAT,
      sequenceNumber: next,
      invoiceNumber: `BLOCK-${RUN_ID}`,
      seller: {
        legalNameAr: "مانع",
        legalNameEn: null,
        vatNumber: SELLER_VAT,
        crNumber: null,
        addressLines: [],
      },
      buyerName: "blocker",
      issuedAt: new Date(),
      suppliedAt: new Date(),
      subtotal: 0,
      vatAmount: 0,
      total: 0,
      vatRateBasisPoints: 1500,
      qrBase64: "-",
      sourcePaymentEventId: `blocker-${RUN_ID}`,
      provider: "test",
      providerPaymentId: `blocker-${RUN_ID}`,
      attemptId: `blocker-${RUN_ID}`,
    });

    const failed = await webhook(payment.id);
    expect(failed.status).toBeGreaterThanOrEqual(500);
    // Nothing of the settlement committed: no ledger row, no plan, no invoice.
    expect(
      await db
        .select()
        .from(paymentEvent)
        .where(eq(paymentEvent.providerPaymentId, payment.id)),
    ).toHaveLength(0);
    const [still] = await db
      .select()
      .from(paymentAttempt)
      .where(eq(paymentAttempt.id, attempt.id));
    expect(still).toMatchObject({ status: "pending", subscriptionId: null });
    expect(await subscriptionsOf(referenceId)).toHaveLength(0);
    expect(await invoicesOf(referenceId)).toHaveLength(0);

    // Move the counter past the blocker (test-only repair); Moyasar retries.
    await db
      .update(taxInvoiceCounter)
      .set({ lastNumber: next })
      .where(eq(taxInvoiceCounter.sellerVatNumber, SELLER_VAT));
    expect((await webhook(payment.id)).status).toBe(200);
    const [invoice] = await invoicesOf(referenceId);
    expect(invoice!.sequenceNumber).toBe(next + 1);
    const ledger = await db
      .select()
      .from(paymentEvent)
      .where(eq(paymentEvent.providerPaymentId, payment.id));
    expect(ledger.map((row) => row.type)).toEqual(["confirmed"]);
    expect(invoice!.sourcePaymentEventId).toBe(ledger[0]!.id);
    expect(await subscriptionsOf(referenceId)).toHaveLength(1);
  });
});

/** The trigger's error, wherever the driver puts it (message or cause). */
const appendOnlyError = (query: Promise<unknown>) =>
  query.then(
    () => "no error",
    (error: unknown) => {
      for (
        let e: unknown = error;
        e && typeof e === "object";
        e = (e as { cause?: unknown }).cause
      ) {
        const { message, code } = e as { message?: string; code?: string };
        if (message?.includes("append-only")) return `${code}: append-only`;
      }
      return String(error);
    },
  );

describe("immutability", () => {
  it("the database rejects UPDATE and DELETE of invoices and lines", async () => {
    const [invoice] = await invoicesOf(orgA);
    expect(invoice).toBeDefined();
    const refused = "23001: append-only"; // restrict_violation
    expect(
      await appendOnlyError(
        db
          .update(taxInvoice)
          .set({ total: 1 })
          .where(eq(taxInvoice.id, invoice!.id)),
      ),
    ).toBe(refused);
    expect(
      await appendOnlyError(
        db.delete(taxInvoice).where(eq(taxInvoice.id, invoice!.id)),
      ),
    ).toBe(refused);
    expect(
      await appendOnlyError(
        db
          .update(taxInvoiceLine)
          .set({ descriptionAr: "x" })
          .where(eq(taxInvoiceLine.invoiceId, invoice!.id)),
      ),
    ).toBe(refused);
    expect(
      await appendOnlyError(
        db
          .delete(taxInvoiceLine)
          .where(eq(taxInvoiceLine.invoiceId, invoice!.id)),
      ),
    ).toBe(refused);
    // No line can be added to an invoice issued in an earlier transaction.
    expect(
      await appendOnlyError(
        db.insert(taxInvoiceLine).values({
          invoiceId: invoice!.id,
          lineNumber: 2,
          descriptionAr: "بند إضافي",
          quantity: 1,
          unitPrice: 0,
          lineNet: 0,
          vatAmount: 0,
          lineTotal: 0,
          vatRateBasisPoints: 1500,
        }),
      ),
    ).toBe(refused);
    // A no-op update is refused too: the guard is per row, not per change.
    expect(
      await appendOnlyError(
        db.execute(
          sql`UPDATE tax_invoice SET status = 'issued' WHERE id = ${invoice!.id}`,
        ),
      ),
    ).toBe(refused);
    const [still] = await invoicesOf(orgA);
    expect(still).toEqual(invoice);
  });
});

describe("invoice routes", () => {
  it("lists and shows invoices to the owner and an admin, never cached", async () => {
    for (const actor of [owner, admin]) {
      const list = await call(
        actor,
        `/api/billing/invoices?referenceId=${orgA}`,
      );
      expect(list.status).toBe(200);
      expect(list.headers.get("cache-control")).toBe("no-store");
      const rows = (await list.json()) as { id: string; total: number }[];
      expect(rows).toHaveLength(1);
      const detail = await call(
        actor,
        `/api/billing/invoices/${rows[0]!.id}?referenceId=${orgA}`,
      );
      expect(detail.status).toBe(200);
      expect(detail.headers.get("cache-control")).toBe("no-store");
      const body = (await detail.json()) as {
        invoice: { total: number; qrBase64: string };
        lines: unknown[];
      };
      expect(body.invoice.total).toBe(9_900);
      expect(body.lines).toHaveLength(1);
    }
  });

  it("refuses members, other tenants and anonymous callers", async () => {
    const [invoice] = await invoicesOf(orgA);
    expect(
      (await call(member, `/api/billing/invoices?referenceId=${orgA}`)).status,
    ).toBe(403);
    expect(
      (
        await call(
          member,
          `/api/billing/invoices/${invoice!.id}?referenceId=${orgA}`,
        )
      ).status,
    ).toBe(403);
    expect(
      (await call(otherOwner, `/api/billing/invoices?referenceId=${orgA}`))
        .status,
    ).toBe(403);
    // Another tenant's id under the caller's own workspace: not found.
    expect(
      (
        await call(
          otherOwner,
          `/api/billing/invoices/${invoice!.id}?referenceId=${orgB}`,
        )
      ).status,
    ).toBe(404);
    const own = await call(
      otherOwner,
      `/api/billing/invoices?referenceId=${orgB}`,
    );
    expect(own.status).toBe(200);
    expect(await own.json()).toEqual([]);
    expect(
      (await call(null, `/api/billing/invoices?referenceId=${orgA}`)).status,
    ).toBe(401);
  });

  it("admin summary reports invoicing status by env name only", async () => {
    expect((await call(owner, "/api/admin/summary")).status).toBe(403);
    const platformAdmin = await signIn("platform", "admin");
    const res = await call(platformAdmin, "/api/admin/summary");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { invoicing: unknown };
    expect(body.invoicing).toEqual({ enabled: true, problems: [] });
    expect(JSON.stringify(body)).not.toContain(SELLER_VAT);
  });

  it("admin funnel is admin-only and returns counts, never workspace data", async () => {
    expect((await call(owner, "/api/admin/funnel")).status).toBe(403);
    const platformAdmin = await signIn("platform", "admin");
    const res = await call(platformAdmin, "/api/admin/funnel?days=30");
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(
      [
        "activatedWithin24h",
        "days",
        "firstCitedAnswer",
        "live",
        "mrr",
        "payingWorkspaces",
        "withAgent",
        "withReadySource",
        "workspaces",
      ].sort(),
    );
    expect(Object.values(body).every((v) => typeof v === "number")).toBe(true);
    expect(body.workspaces as number).toBeGreaterThanOrEqual(1);
    expect((await call(platformAdmin, "/api/admin/funnel?days=0")).status).toBe(
      422,
    );
  });
});
