/**
 * WhatsApp opt-out / opt-in keywords (issue #66, slice 2).
 *
 * Rule: an inbound message that is exactly an opt-out keyword (after
 * trimming, lower-casing and Arabic letter normalisation) records an opt-out
 * for that contact on that connection; an opt-in keyword removes it. Any
 * other message changes nothing. An opt-out only blocks business-initiated
 * (template) sends: a later customer message still opens the 24h window for
 * free-form replies, but templates stay refused until the customer sends an
 * opt-in keyword. Both transitions are audited. A keyword message does not
 * start an AI turn (no bot answer to "STOP").
 */
import { and, eq } from "@workspace/db";
import { whatsappOptOut } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { recordAuditEvent } from "../audit/service";

/** Normalised forms (see `normalizeKeyword`); edit here to extend. */
export const OPT_OUT_KEYWORDS: readonly string[] = [
  "stop",
  "unsubscribe",
  "الغاء",
  "ايقاف",
  "توقف",
];
export const OPT_IN_KEYWORDS: readonly string[] = [
  "start",
  "subscribe",
  "اشتراك",
  "اشترك",
];

// Arabic diacritics and tatweel; trailing punctuation the customer may add.
const ARABIC_MARKS = /[ً-ٰٟـ]/g;
const EDGE_PUNCTUATION = /^[\s.!،,؟?]+|[\s.!،,؟?]+$/g;

export function normalizeKeyword(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(ARABIC_MARKS, "")
    .replace(/[أإآ]/g, "ا")
    .replace(EDGE_PUNCTUATION, "");
}

export type OptKeyword = "opt_out" | "opt_in";

export function classifyOptKeyword(
  text: string,
  lists: { optOut: readonly string[]; optIn: readonly string[] } = {
    optOut: OPT_OUT_KEYWORDS,
    optIn: OPT_IN_KEYWORDS,
  },
): OptKeyword | null {
  // Long messages are conversation, never a keyword.
  if (text.length > 40) return null;
  const word = normalizeKeyword(text);
  if (lists.optOut.includes(word)) return "opt_out";
  if (lists.optIn.includes(word)) return "opt_in";
  return null;
}

/**
 * Applies an opt keyword from an inbound message. Returns the transition
 * that happened, or null (not a keyword, or already in that state).
 */
export async function applyOptKeyword(input: {
  workspaceId: string;
  connectionId: string;
  contactId: string;
  messageId: string;
  text: string;
}): Promise<"opted_out" | "opted_in" | null> {
  const kind = classifyOptKeyword(input.text);
  if (!kind) return null;
  const keyword = normalizeKeyword(input.text);

  return db.transaction(async (tx) => {
    const changed =
      kind === "opt_out"
        ? await tx
            .insert(whatsappOptOut)
            .values({
              workspaceId: input.workspaceId,
              connectionId: input.connectionId,
              contactId: input.contactId,
              keyword,
              sourceMessageId: input.messageId,
            })
            .onConflictDoNothing({
              target: [whatsappOptOut.connectionId, whatsappOptOut.contactId],
            })
            .returning({ id: whatsappOptOut.id })
        : await tx
            .delete(whatsappOptOut)
            .where(
              and(
                eq(whatsappOptOut.workspaceId, input.workspaceId),
                eq(whatsappOptOut.connectionId, input.connectionId),
                eq(whatsappOptOut.contactId, input.contactId),
              ),
            )
            .returning({ id: whatsappOptOut.id });
    if (changed.length === 0) return null;

    await recordAuditEvent(
      {
        workspaceId: input.workspaceId,
        actorType: "webhook",
        action:
          kind === "opt_out"
            ? "whatsapp.contact_opted_out"
            : "whatsapp.contact_opted_in",
        resourceType: "contact",
        resourceId: input.contactId,
        diff: {
          connectionId: input.connectionId,
          keyword,
          messageId: input.messageId,
        },
      },
      tx,
    );
    return kind === "opt_out" ? "opted_out" : "opted_in";
  });
}
