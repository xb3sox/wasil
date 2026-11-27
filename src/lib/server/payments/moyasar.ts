import "server-only";
import { timingSafeEqual } from "node:crypto";
import type { PlanId } from "@/lib/types";
import { planOf } from "@/lib/plans";
import { APP_URL, MOYASAR_SECRET_KEY, MOYASAR_WEBHOOK_SECRET } from "@/lib/server/config";
import { logWarn } from "@/lib/server/logger";
import { asPlan, type NormalizedPaymentEvent, type PaymentsAdapter } from "./adapter";

/**
 * Moyasar provider — the Saudi PSP (Mada / Apple Pay / mada+Visa+MC, SAR).
 * Zero-dependency fetch client (the ISSUE-115 no-SDK law — same as the S3
 * backend) speaking the public REST API: https://docs.moyasar.com
 *
 *  - Checkout = Invoices API (`POST /v1/invoices`): a HOSTED payment page
 *    (the close analog of a Stripe Checkout session). `metadata: {orgId,
 *    plan}` rides on the invoice so webhooks resolve the tenant (parity with
 *    the Stripe metadata contract, ISSUE-027 req. 2). Amounts are halalas
 *    (1.00 SAR = 100).
 *  - Webhooks come in two shapes and BOTH are verified FAIL-CLOSED:
 *      1. account-webhook envelope `{id, type, secret_token, data}` — the
 *         consumer-assigned secret_token must match MOYASAR_WEBHOOK_SECRET
 *         (timing-safe) when the envelope shape is detected.
 *      2. invoice callback (the `callback_url` delivery) — the raw invoice
 *         object, unsigned by Moyasar; verification is the authoritative
 *         FETCH-BACK: `GET /v1/invoices/{id}` with the server secret key and
 *         only the API's own status/metadata/amount are trusted.
 *    After verification both shapes normalize identically:
 *      paid   → checkout.completed  ·  refunded → subscription.canceled
 *  - No native subscriptions (D43): one invoice per billing period; renewal
 *    invoicing is a product decision recorded there. cancelAtPeriodEnd is a
 *    no-op.
 *
 * SANDBOX STATUS: implemented against the public docs; live verification is
 * BLOCKED on test credentials (recorded in the ISSUE-027 execution record) —
 * never fake them.
 */

const API_BASE = "https://api.moyasar.com/v1";
const FETCH_TIMEOUT_MS = 10_000;

interface MoyasarInvoice {
  id: string;
  status: string; // initiated | paid | failed | refunded | canceled | on_hold | expired | voided
  amount: number; // halalas
  currency: string;
  description?: string;
  metadata?: Record<string, string> | null;
  url?: string; // hosted checkout page
  created_at?: string;
  updated_at?: string;
}

interface MoyasarWebhookEnvelope {
  id?: string;
  type?: string; // payment_paid | payment_failed | payment_refunded | payment_voided | ...
  created_at?: string;
  secret_token?: string;
  live?: boolean;
  data?: {
    id?: string;
    status?: string;
    amount?: number;
    invoice_id?: string;
    metadata?: Record<string, string> | null;
    [k: string]: unknown;
  };
}

function authHeaders(): HeadersInit {
  // Moyasar auth = HTTP Basic with the secret key as the username.
  const basic = Buffer.from(`${MOYASAR_SECRET_KEY}:`).toString("base64");
  return { authorization: `Basic ${basic}`, "content-type": "application/json" };
}

async function moyasarFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { ...authHeaders(), ...(init?.headers ?? {}) },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    // Network/timeout — transient by definition; let the caller 500 so the
    // PSP retry schedule (Moyasar retries 5×) can redeliver.
    throw new Error(`[payments:moyasar] fetch failed: ${path}`, { cause: err });
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    // 4xx from a verified-key call = request problem (bad amount, auth…) —
    // surfaced as an error so callers never mistake it for success.
    throw new Error(`[payments:moyasar] ${path} → ${res.status}: ${body.slice(0, 300)}`);
  }
  return (await res.json()) as T;
}

/** Authoritative invoice read — the verification backbone for BOTH shapes. */
async function fetchInvoice(invoiceId: string): Promise<MoyasarInvoice | null> {
  try {
    return await moyasarFetch<MoyasarInvoice>(`/invoices/${encodeURIComponent(invoiceId)}`);
  } catch (err) {
    const msg = String(err);
    if (msg.includes("→ 404")) return null; // not our invoice / deleted
    throw err; // transient → 500 → PSP retries
  }
}

/** Timing-safe string compare (token equality must not leak via early exit). */
function tokenEquals(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/** Normalize a VERIFIED invoice into a payment event (shared by both shapes). */
function invoiceToEvent(invoice: MoyasarInvoice, rawType: string, createdMs: number | null): NormalizedPaymentEvent {
  const orgId = invoice.metadata?.orgId ?? null;
  const plan = asPlan(invoice.metadata?.plan);
  const base = { orgId, plan, customerRef: null, createdMs, rawType } as const;
  if (invoice.status === "paid" && orgId && plan) {
    // Integrity: the plan's own price must match what was actually charged
    // (halalas). A mismatch is never a state change — log + ack.
    const expectedHalalas = planOf(plan).priceSAR * 100;
    if (invoice.amount !== expectedHalalas) {
      logWarn("[payments:moyasar] invoice amount ≠ plan price — acking without applying", {
        invoiceId: invoice.id,
        amount: invoice.amount,
        expectedHalalas,
        plan,
      });
      return { ...base, kind: "other", plan: null, paymentRef: invoice.id };
    }
    return { ...base, kind: "checkout.completed", paymentRef: invoice.id };
  }
  if ((invoice.status === "refunded" || invoice.status === "voided") && orgId) {
    // Refund/void = the customer's money went back → drop to TRIAL
    // (the Stripe analog: customer.subscription.deleted).
    return { ...base, kind: "subscription.canceled", paymentRef: invoice.id };
  }
  // initiated/failed/canceled/on_hold/expired — no state change.
  return { ...base, kind: "other", paymentRef: invoice.id };
}

export const moyasarAdapter: PaymentsAdapter = {
  id: "moyasar",

  isCheckoutConfigured: () => Boolean(MOYASAR_SECRET_KEY),
  // Fetch-back verification needs the API secret; the envelope shape
  // additionally requires the webhook token (enforced at parse time).
  isWebhookConfigured: () => Boolean(MOYASAR_SECRET_KEY),
  isLiveMode: () => Boolean(MOYASAR_SECRET_KEY && MOYASAR_WEBHOOK_SECRET),
  isPlanEnabled: (plan: PlanId) => planOf(plan).priceSAR > 0, // ENTERPRISE (by quotation) is never self-serve

  async createCheckout({ orgId, orgName, plan }) {
    const price = planOf(plan);
    if (price.priceSAR <= 0) throw new Error("[payments:moyasar] plan not enabled — price is 0");
    if (!APP_URL) throw new Error("[payments:moyasar] APP_URL is required for invoice redirects");
    const invoice = await moyasarFetch<MoyasarInvoice>("/invoices", {
      method: "POST",
      body: JSON.stringify({
        amount: price.priceSAR * 100, // halalas
        currency: "SAR",
        description: `Wasil — ${price.nameEn} subscription (${orgName})`,
        // Server-to-server notification when the invoice is paid (webhook
        // shape #2). The account webhook (shape #1) is registered in the
        // Moyasar dashboard pointing at the same route.
        callback_url: `${APP_URL}/api/billing/webhook`,
        success_url: `${APP_URL}/?view=billing&payments=success`,
        back_url: `${APP_URL}/?view=billing&payments=cancel`,
        metadata: { orgId, plan },
      }),
    });
    if (!invoice.url) throw new Error("[payments:moyasar] invoice created without a checkout url");
    return { url: invoice.url, sessionId: invoice.id };
  },

  async verifyAndParseWebhook(rawBody) {
    if (!MOYASAR_SECRET_KEY) return null; // route already 503s — defensive
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return null; // malformed → 400
    }
    if (typeof parsed !== "object" || parsed === null) return null;
    const body = parsed as MoyasarWebhookEnvelope & Partial<MoyasarInvoice>;

    // Shape #1 — account-webhook envelope (has a `type` + `data` payload).
    if (typeof body.type === "string" && typeof body.data === "object" && body.data !== null) {
      // The envelope MUST carry the consumer-assigned secret token, and it
      // must match — fail-closed (unverifiable envelope = reject, even if
      // MOYASAR_WEBHOOK_SECRET is unset).
      if (!MOYASAR_WEBHOOK_SECRET) {
        logWarn("[payments:moyasar] envelope webhook received but MOYASAR_WEBHOOK_SECRET is unset — rejecting", {});
        return null;
      }
      if (typeof body.secret_token !== "string" || !tokenEquals(body.secret_token, MOYASAR_WEBHOOK_SECRET)) {
        return null; // → 400
      }
      const createdMs = body.created_at ? Date.parse(body.created_at) : null;
      if (body.type === "payment_paid" || body.type === "payment_refunded" || body.type === "payment_voided") {
        const invoiceId = body.data.invoice_id;
        if (!invoiceId) return { kind: "other", orgId: null, plan: null, paymentRef: null, customerRef: null, createdMs, rawType: body.type };
        const invoice = await fetchInvoice(invoiceId);
        if (!invoice) return { kind: "other", orgId: null, plan: null, paymentRef: null, customerRef: null, createdMs, rawType: body.type };
        return invoiceToEvent(invoice, body.type, createdMs);
      }
      // payment_failed / payment_authorized / card_auth_* / … — ack.
      return { kind: "other", orgId: null, plan: null, paymentRef: null, customerRef: null, createdMs, rawType: body.type };
    }

    // Shape #2 — invoice callback (the callback_url delivery): the raw
    // invoice object, UNSIGNED by Moyasar. The fetch-back below is the only
    // trusted source — nothing in this body is honored directly.
    if (typeof body.id === "string" && typeof body.status === "string") {
      const invoice = await fetchInvoice(body.id);
      if (!invoice) return null; // not ours / deleted → 400
      const createdMs = invoice.updated_at ? Date.parse(invoice.updated_at) : null;
      return invoiceToEvent(invoice, "invoice_callback", createdMs);
    }

    return null; // unknown shape → 400
  },

  async cancelAtPeriodEnd() {
    /* no-op — Moyasar has no subscription objects (D43: invoice-per-period) */
  },

  unconfiguredMessage: "الفواتير المباشرة غير مهيأة — أضف PAYMENTS_PROVIDER=moyasar و MOYASAR_SECRET_KEY",
  planNotEnabledMessage: "الدفع المباشر غير مفعّل لهذه الخطة — لا يوجد سعر موجّه لها بعد",
};
