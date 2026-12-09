import * as z from "zod";

import { and, desc, eq, like, or, sql } from "@workspace/db";
import { sallaStoreEvent } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import type { SQL } from "@workspace/db";

/**
 * Store webhooks kept for the workspace (issue #99): `order.created` and
 * `abandoned.cart` (and its `.update`). Only a summary is stored: the
 * order or cart, its total and item count, and how to reach the customer.
 * Addresses, payment details and the raw payload never are.
 */

export type SallaStoreEventType = "order_created" | "cart_abandoned";

const EVENT_TYPES: Record<string, SallaStoreEventType> = {
  "order.created": "order_created",
  "abandoned.cart": "cart_abandoned",
  "abandoned.cart.update": "cart_abandoned",
};

export function isSallaStoreEventName(event: string): boolean {
  return Object.hasOwn(EVENT_TYPES, event);
}

export interface SallaStoreEventRecord {
  type: SallaStoreEventType;
  merchantId: string;
  resourceId: string;
  reference: string | null;
  status: string | null;
  total: number | null;
  currency: string | null;
  itemCount: number | null;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  checkoutUrl: string | null;
  occurredAt: Date;
}

const idSchema = z.union([z.number(), z.string().min(1)]).transform(String);
const optionalText = z.string().nullable().optional().catch(null);
const amountSchema = z
  .union([
    z.number(),
    z.object({ amount: z.coerce.number(), currency: optionalText }).loose(),
  ])
  .nullable()
  .optional()
  .catch(null);

const payloadSchema = z
  .object({
    event: z.string(),
    merchant: idSchema,
    created_at: optionalText,
    data: z
      .object({
        id: idSchema,
        reference_id: idSchema.nullable().optional().catch(null),
        status: z
          .object({ slug: optionalText })
          .loose()
          .nullable()
          .optional()
          .catch(null),
        amounts: z
          .object({ total: amountSchema })
          .loose()
          .nullable()
          .optional()
          .catch(null),
        total: amountSchema,
        currency: optionalText,
        checkout_url: optionalText,
        customer: z
          .object({
            name: optionalText,
            first_name: optionalText,
            last_name: optionalText,
            mobile: z
              .union([z.number(), z.string()])
              .nullable()
              .optional()
              .catch(null),
            mobile_code: optionalText,
            email: optionalText,
          })
          .loose()
          .nullable()
          .optional()
          .catch(null),
        items: z
          .array(
            z
              .object({
                quantity: z.coerce.number().nullable().optional().catch(null),
              })
              .loose(),
          )
          .nullable()
          .optional()
          .catch(null),
      })
      .loose(),
  })
  .loose();

const MAX_TEXT = 200;
const MAX_URL = 2048;

function cap(value: string | null | undefined, max = MAX_TEXT): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

/**
 * A phone as digits with its country code, so the same number written
 * `+966 55…`, `0096655…` or `55…` with code `+966` reads the same.
 */
/** Most items one order or cart is counted with (the column is an integer). */
const MAX_ITEM_COUNT = 1_000_000;

/** Whole items: quantities sold by weight (1.5 kg) round, the sum is capped. */
function countItems(items: { quantity?: number | null }[]): number {
  const total = items.reduce((sum, item) => {
    const quantity = item.quantity ?? 1;
    return sum + (Number.isFinite(quantity) ? Math.max(0, quantity) : 0);
  }, 0);
  return Math.min(MAX_ITEM_COUNT, Math.round(total));
}

export function sallaPhoneDigits(
  mobile: string | number | null | undefined,
  mobileCode: string | null | undefined,
): string | null {
  const raw = String(mobile ?? "").trim();
  let digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (!raw.startsWith("+")) {
    const code = (mobileCode ?? "").replace(/\D/g, "");
    if (code && !digits.startsWith(code)) {
      digits = `${code}${digits.replace(/^0+/, "")}`;
    }
  }
  return digits.slice(0, 20) || null;
}

function httpsUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString().slice(0, MAX_URL) : null;
  } catch {
    return null;
  }
}

function amountOf(value: z.infer<typeof amountSchema>): {
  amount: number | null;
  currency: string | null;
} {
  if (typeof value === "number") return { amount: value, currency: null };
  return { amount: value?.amount ?? null, currency: value?.currency ?? null };
}

/** A store webhook as the row to keep, or null for any other event. */
export function parseSallaStoreEvent(
  payload: unknown,
  now: Date = new Date(),
): SallaStoreEventRecord | null {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) return null;
  const type = EVENT_TYPES[parsed.data.event];
  if (!type) return null;
  const { data } = parsed.data;

  const total = amountOf(data.amounts?.total ?? data.total);
  const customer = data.customer;
  const name =
    customer?.name ??
    [customer?.first_name, customer?.last_name].filter(Boolean).join(" ");
  const email = cap(customer?.email, 254)?.toLowerCase() ?? null;
  const items = data.items ?? null;
  const eventTime = parsed.data.created_at
    ? Date.parse(parsed.data.created_at)
    : Number.NaN;

  return {
    type,
    merchantId: parsed.data.merchant,
    resourceId: data.id,
    reference: type === "order_created" ? (data.reference_id ?? null) : null,
    status: type === "order_created" ? cap(data.status?.slug, 64) : null,
    total:
      total.amount !== null && Number.isFinite(total.amount)
        ? total.amount
        : null,
    currency: cap(total.currency ?? data.currency, 8),
    itemCount: items ? countItems(items) : null,
    customerName: cap(name),
    customerPhone: sallaPhoneDigits(customer?.mobile, customer?.mobile_code),
    customerEmail: email?.includes("@") ? email : null,
    checkoutUrl: type === "cart_abandoned" ? httpsUrl(data.checkout_url) : null,
    occurredAt: Number.isNaN(eventTime) ? now : new Date(eventTime),
  };
}

/**
 * Keeps one event for each workspace connected to its store. A repeated
 * delivery (Salla retries, or a cart updated again) updates the same row,
 * and only with a newer or equal event time, so a late retry never
 * overwrites a newer cart.
 */
export async function storeSallaStoreEvent(
  workspaceIds: readonly string[],
  record: SallaStoreEventRecord,
): Promise<void> {
  if (workspaceIds.length === 0) return;
  const { type, resourceId, merchantId, ...summary } = record;
  await db
    .insert(sallaStoreEvent)
    .values(
      workspaceIds.map((workspaceId) => ({
        workspaceId,
        type,
        resourceId,
        merchantId,
        ...summary,
      })),
    )
    .onConflictDoUpdate({
      target: [
        sallaStoreEvent.workspaceId,
        sallaStoreEvent.type,
        sallaStoreEvent.resourceId,
      ],
      set: { merchantId, ...summary },
      setWhere: sql`excluded.occurred_at >= ${sallaStoreEvent.occurredAt}`,
    });
}

export const SALLA_EVENTS_PAGE_SIZE = 50;

/** The workspace's latest store events, newest first. */
export async function listSallaStoreEvents(
  workspaceId: string,
  options: { type?: SallaStoreEventType; limit?: number } = {},
) {
  return db
    .select({
      id: sallaStoreEvent.id,
      type: sallaStoreEvent.type,
      resourceId: sallaStoreEvent.resourceId,
      reference: sallaStoreEvent.reference,
      status: sallaStoreEvent.status,
      total: sallaStoreEvent.total,
      currency: sallaStoreEvent.currency,
      itemCount: sallaStoreEvent.itemCount,
      customerName: sallaStoreEvent.customerName,
      customerPhone: sallaStoreEvent.customerPhone,
      customerEmail: sallaStoreEvent.customerEmail,
      checkoutUrl: sallaStoreEvent.checkoutUrl,
      occurredAt: sallaStoreEvent.occurredAt,
    })
    .from(sallaStoreEvent)
    .where(
      and(
        eq(sallaStoreEvent.workspaceId, workspaceId),
        options.type ? eq(sallaStoreEvent.type, options.type) : undefined,
      ),
    )
    .orderBy(desc(sallaStoreEvent.occurredAt), desc(sallaStoreEvent.id))
    .limit(options.limit ?? SALLA_EVENTS_PAGE_SIZE);
}

/** Shortest national number two phones are matched on by their ending. */
const MIN_NATIONAL_DIGITS = 8;

/**
 * The store events that name a contact: the same email, or the same phone
 * written with or without its country code ("+966 55…", "055…", "96655…"
 * all match: one number's national part ends the other). Used by the
 * contact erase; null when the contact has neither.
 */
export function sallaEventsOfContact(contact: {
  phone: string | null;
  email: string | null;
}): SQL | null {
  const digits = sallaPhoneDigits(contact.phone, null);
  const national = digits?.replace(/^0+/, "") ?? "";
  const email = contact.email?.trim().toLowerCase() || null;
  const stored = sql`ltrim(${sallaStoreEvent.customerPhone}, '0')`;
  const matches = [
    digits ? eq(sallaStoreEvent.customerPhone, digits) : undefined,
    // Digits only: no LIKE wildcards can come in.
    national.length >= MIN_NATIONAL_DIGITS
      ? like(sallaStoreEvent.customerPhone, `%${national}`)
      : undefined,
    digits
      ? sql`(length(${stored}) >= ${MIN_NATIONAL_DIGITS} and ${digits} like ('%' || ${stored}))`
      : undefined,
    email ? eq(sallaStoreEvent.customerEmail, email) : undefined,
  ].filter((condition): condition is SQL => condition !== undefined);
  return matches.length > 0 ? (or(...matches) ?? null) : null;
}
