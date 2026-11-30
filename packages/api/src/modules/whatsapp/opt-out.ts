/**
 * WhatsApp opt-out / opt-in keywords (issue #66, slice 2).
 *
 * Rule: an inbound message that is exactly an opt-out keyword (after
 * trimming, lower-casing and Arabic letter normalisation) records an opt-out
 * for that contact on that connection; an opt-in keyword lifts it. Any
 * other message changes nothing. An opt-out only blocks business-initiated
 * (template) sends: a later customer message still opens the 24h window for
 * free-form replies, but templates stay refused until the customer sends an
 * opt-in keyword. Both transitions are audited. A keyword message does not
 * start an AI turn (no bot answer to "STOP").
 */
import { and, eq, sql } from "@workspace/db";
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
 * Applies an opt keyword from an inbound message. Consent follows Meta's
 * timestamp of the keyword (`eventAt`), not delivery order: a keyword older
 * than the stored one is ignored, so a late START never undoes a newer STOP
 * (and an opt-in is recorded even with nothing to lift, so a late older STOP
 * cannot win either). Meta's timestamps have second precision: on a tie the
 * opt-out wins, whatever the delivery order. Idempotent, so a redelivered
 * keyword is safe. Returns the transition that happened, or null.
 */
export async function applyOptKeyword(input: {
  workspaceId: string;
  connectionId: string;
  contactId: string;
  messageId: string;
  text: string;
  eventAt: Date;
}): Promise<"opted_out" | "opted_in" | null> {
  const kind = classifyOptKeyword(input.text);
  if (!kind) return null;
  const keyword = normalizeKeyword(input.text);
  const optedOut = kind === "opt_out";

  return db.transaction(async (tx) => {
    // Serialises keywords of one contact on one number, also before the
    // first row exists, so each transition is read and audited exactly once.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`wa-consent:${input.connectionId}:${input.contactId}`}))`,
    );
    const scope = and(
      eq(whatsappOptOut.workspaceId, input.workspaceId),
      eq(whatsappOptOut.connectionId, input.connectionId),
      eq(whatsappOptOut.contactId, input.contactId),
    );
    const [previous] = await tx
      .select({
        optedOut: whatsappOptOut.optedOut,
        eventAt: whatsappOptOut.eventAt,
      })
      .from(whatsappOptOut)
      .where(scope)
      .limit(1)
      .for("update");
    if (previous) {
      const stored = previous.eventAt.getTime();
      const incoming = input.eventAt.getTime();
      if (stored > incoming || (stored === incoming && !optedOut)) return null;
    }

    const written = await tx
      .insert(whatsappOptOut)
      .values({
        workspaceId: input.workspaceId,
        connectionId: input.connectionId,
        contactId: input.contactId,
        optedOut,
        eventAt: input.eventAt,
        keyword,
        sourceMessageId: input.messageId,
      })
      .onConflictDoUpdate({
        target: [whatsappOptOut.connectionId, whatsappOptOut.contactId],
        set: {
          optedOut,
          eventAt: input.eventAt,
          keyword,
          sourceMessageId: input.messageId,
        },
        // Same ordering rule against a concurrent writer.
        setWhere: sql`(${whatsappOptOut.eventAt} < ${input.eventAt.toISOString()}::timestamp or (${whatsappOptOut.eventAt} = ${input.eventAt.toISOString()}::timestamp and ${optedOut})) and ${whatsappOptOut.workspaceId} = ${input.workspaceId}`,
      })
      .returning({ id: whatsappOptOut.id });
    const changed = (previous?.optedOut ?? false) !== optedOut;
    if (written.length === 0 || !changed) return null;

    await recordAuditEvent(
      {
        workspaceId: input.workspaceId,
        actorType: "webhook",
        action: optedOut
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
    return optedOut ? "opted_out" : "opted_in";
  });
}
