/**
 * Shopify order webhooks that send WhatsApp event templates (#532):
 * `orders/create` (new order) and `orders/fulfilled` (order shipped). The
 * webhook router verifies the HMAC and finds the workspaces connected to the
 * shop; this module reads the order and hands it to the WhatsApp event
 * dispatcher, once per workspace. The order itself is never stored: only the
 * filled template (as the WhatsApp message) and the send log row.
 */
import * as z from "zod";

import { db } from "@workspace/db/server";

import { dispatchWhatsAppEvent } from "../../whatsapp/event-templates";

import type {
  WhatsAppEventOutcome,
  WhatsAppEventValues,
} from "../../whatsapp/event-templates";
import type { WhatsAppEvent } from "@workspace/shared/constants";

/** Topics subscribed on connect, and the event each one is. */
export const SHOPIFY_ORDER_TOPICS = {
  "orders/create": "order_created",
  "orders/fulfilled": "order_fulfilled",
} as const satisfies Record<string, WhatsAppEvent>;

export type ShopifyOrderTopic = keyof typeof SHOPIFY_ORDER_TOPICS;

export function isShopifyOrderTopic(topic: string): topic is ShopifyOrderTopic {
  return Object.hasOwn(SHOPIFY_ORDER_TOPICS, topic);
}

const text = z.string().nullable().optional();

const personSchema = z
  .object({ first_name: text, phone: text })
  .loose()
  .nullable()
  .optional();

export const shopifyOrderSchema = z
  .object({
    id: z.union([z.number().int().positive(), z.string().regex(/^\d+$/)]),
    name: text,
    order_number: z.number().int().nullable().optional(),
    phone: text,
    customer_locale: text,
    total_price: text,
    currency: text,
    order_status_url: text,
    customer: personSchema,
    shipping_address: personSchema,
    billing_address: personSchema,
    fulfillments: z
      .array(
        z
          .object({
            tracking_number: text,
            tracking_numbers: z.array(z.string()).nullable().optional(),
            tracking_url: text,
            tracking_urls: z.array(z.string()).nullable().optional(),
          })
          .loose(),
      )
      .nullable()
      .optional(),
  })
  .loose();

export type ShopifyOrder = z.infer<typeof shopifyOrderSchema>;

export interface ShopifyOrderEvent {
  topic: ShopifyOrderTopic;
  /** Normalized `<store>.myshopify.com` the webhook is for. */
  shop: string;
  order: ShopifyOrder;
}

/** The order from a webhook body; null when it is not an order. */
export function parseShopifyOrder(rawBody: Buffer): ShopifyOrder | null {
  try {
    const parsed = shopifyOrderSchema.safeParse(
      JSON.parse(rawBody.toString("utf8")),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const first = (...values: (string | null | undefined)[]) =>
  values.find((value) => value?.trim()) ?? null;

/** The values a template mapped to the order event can use. */
export function shopifyOrderValues(
  order: ShopifyOrder,
  contactName: string | null,
): WhatsAppEventValues {
  // The latest fulfillment carries the tracking of the shipment just sent.
  const shipment = order.fulfillments?.at(-1);
  return {
    customer_name: first(
      order.customer?.first_name,
      order.shipping_address?.first_name,
      order.billing_address?.first_name,
      contactName,
    ),
    order_number: first(
      order.name,
      order.order_number ? `#${order.order_number}` : null,
    ),
    order_total:
      order.total_price && order.currency
        ? `${order.total_price} ${order.currency}`
        : null,
    order_status_url: order.order_status_url,
    tracking_number: first(
      shipment?.tracking_number,
      shipment?.tracking_numbers?.[0],
    ),
    tracking_url: first(shipment?.tracking_url, shipment?.tracking_urls?.[0]),
  };
}

/** The customer's phone: the order's, else the customer's, else an address's. */
export function shopifyOrderPhone(order: ShopifyOrder): string | null {
  return first(
    order.phone,
    order.customer?.phone,
    order.shipping_address?.phone,
    order.billing_address?.phone,
  );
}

/** Sends the template the workspace mapped to this order event, if any. */
export function dispatchShopifyOrderEvent(
  workspaceId: string,
  { topic, shop, order }: ShopifyOrderEvent,
): Promise<WhatsAppEventOutcome> {
  return db.transaction((tx) =>
    dispatchWhatsAppEvent(tx, {
      workspaceId,
      event: SHOPIFY_ORDER_TOPICS[topic],
      eventKey: `shopify:${shop}:${topic}:${order.id}`,
      target: { phone: shopifyOrderPhone(order) },
      language: order.customer_locale ?? null,
      values: ({ contactName }) => shopifyOrderValues(order, contactName),
    }),
  );
}
