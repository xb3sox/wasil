import { and, eq } from "@workspace/db";
import { contact, conversation } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { getTranslation } from "@workspace/i18n/server";
import { logger } from "@workspace/shared/logger";

import { getSallaAccessToken, isSallaConnected } from "./router";
import { lookupSallaOrder } from "./service";

/**
 * Deterministic order-status replies (#99). When a visitor asks about an
 * order and the workspace has Salla connected, the server answers from
 * Salla itself instead of the model, so a status is never invented.
 *
 * The order must match the phone: on WhatsApp the sender's verified number,
 * elsewhere a Saudi mobile the visitor wrote. A mismatch reads exactly like
 * a missing order, so the reply cannot be used to enumerate orders.
 */

/** "order 12345", "طلب رقم 12345", "#12345" (5-12 digits). */
const ORDER_RE =
  /(?:#|\border\b(?:\s*(?:no\.?|number|#))?|طلب(?:ي)?(?:\s*رقم)?|رقم\s*الطلب)\s*[:：]?\s*#?\s*(\d{5,12})\b/iu;
/** Saudi mobile: 05XXXXXXXX, 5XXXXXXXX, +9665XXXXXXXX, 009665XXXXXXXX. */
const PHONE_RE = /(?:\+|00)?(?:966)?0?(5\d{8})\b/u;

const ARABIC_DIGITS = /[٠-٩۰-۹]/gu;
const toLatinDigits = (text: string) =>
  text.replace(ARABIC_DIGITS, (d) => String((d.codePointAt(0) ?? 0x30) & 0xf));

export interface OrderQuery {
  orderNumber: string;
  phone: string | null;
}

export function extractOrderQuery(text: string): OrderQuery | null {
  const latin = toLatinDigits(text);
  const order = ORDER_RE.exec(latin)?.[1];
  if (!order) return null;
  // The phone must not be the order number itself.
  const rest = latin.replace(order, " ");
  const phone = PHONE_RE.exec(rest)?.[1];
  return { orderNumber: order, phone: phone ? `0${phone}` : null };
}

export async function answerOrderStatus(input: {
  workspaceId: string;
  conversationId: string;
  channel: string;
  text: string;
  language: string | undefined;
}): Promise<string | null> {
  const query = extractOrderQuery(input.text);
  if (!query) return null;
  if (!(await isSallaConnected(input.workspaceId))) return null;

  const { t } = await getTranslation({
    locale: input.language,
    ns: "common",
  });
  // WhatsApp: only the sender's verified number counts, never typed text.
  const phone =
    input.channel === "whatsapp"
      ? await whatsappSenderPhone(input.workspaceId, input.conversationId)
      : query.phone;
  if (!phone) {
    return t("orderStatus.askPhone", { order: query.orderNumber });
  }

  try {
    const accessToken = await getSallaAccessToken(input.workspaceId);
    const order = await lookupSallaOrder({
      accessToken,
      orderNumber: query.orderNumber,
      phone,
    });
    if (!order) {
      return t("orderStatus.notFound", { order: query.orderNumber });
    }
    const status = order.status ?? t("orderStatus.unknownStatus");
    return order.total !== null && order.currency
      ? t("orderStatus.foundWithTotal", {
          order: order.referenceId,
          status,
          total: order.total,
          currency: order.currency,
        })
      : t("orderStatus.found", { order: order.referenceId, status });
  } catch (error) {
    // Salla down or token revoked: let the normal chat turn answer.
    logger.warn(
      {
        workspaceId: input.workspaceId,
        error: error instanceof Error ? error.message : String(error),
      },
      "Salla order lookup failed; falling back to the model",
    );
    return null;
  }
}

async function whatsappSenderPhone(
  workspaceId: string,
  conversationId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ phone: contact.phone })
    .from(conversation)
    .innerJoin(
      contact,
      and(
        eq(contact.id, conversation.contactId),
        eq(contact.workspaceId, workspaceId),
      ),
    )
    .where(
      and(
        eq(conversation.id, conversationId),
        eq(conversation.workspaceId, workspaceId),
      ),
    )
    .limit(1);
  return row?.phone ?? null;
}
