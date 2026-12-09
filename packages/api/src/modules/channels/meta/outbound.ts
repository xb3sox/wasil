/**
 * Messenger and Instagram outbound (issue #107): pushes a thread's `pending`
 * agent and staff replies to the customer through the Page, oldest first,
 * the way Telegram's push does (`../telegram/outbound.ts`).
 *
 * Each reply is claimed before it is sent (`metadata.meta.sendingAt`), so
 * concurrent pushes send it once, then settled `sent` (with Meta's message
 * id) or `failed` (with `metadata.deliveryError`, the shape the inbox shows
 * and retries). Outside Meta's 24-hour window nothing is sent: the replies
 * fail as `outside_service_window`. Meta has no idempotency key, so a send
 * whose outcome is unknown is never re-sent automatically; it fails as
 * `delivery_unconfirmed` for staff to retry.
 */
import { and, asc, eq, inArray, sql } from "@workspace/db";
import { conversation, message, metaChannel } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";

// Not from ./parse: that pulls the WhatsApp service (and its HTTP
// middleware) into the worker bundle, which only needs the push.
import { quickRepliesOf } from "../../chat/quick-replies";
import { getMetaClient, metaFailure } from "./client";
import { decryptPageToken, isMetaChannel, parseMetaThreadKey } from "./secrets";
import { getMetaThreadState } from "./window";

import type {
  MetaClient,
  MetaFailure,
  MetaQuickReply,
  MetaResult,
} from "./client";
import type { MetaPlatform } from "./secrets";

/** A claim older than this belongs to a push that died mid-send. */
const STALE_CLAIM_MS = 2 * 60 * 1000;
const MAX_REPLIES_PER_PUSH = 20;

/** Meta's text limits: Messenger 2000, Instagram 1000 characters. */
export const META_TEXT_LIMITS: Record<MetaPlatform, number> = {
  messenger: 2000,
  instagram: 1000,
};
const MAX_QUICK_REPLIES = 13;
const MAX_QUICK_REPLY_TITLE_CHARS = 20;

/** Stored on `message.metadata.deliveryError` for a failed send. */
export interface MetaDeliveryError {
  code: string;
  message: string;
  providerCode: number | null;
  source: "send" | "system";
  at: string;
}

function deliveryError(
  failure: Pick<MetaFailure, "code" | "message" | "providerCode" | "kind">,
  source: MetaDeliveryError["source"],
): MetaDeliveryError {
  return {
    // Meta may have shown it: staff must accept the duplicate risk.
    code: failure.kind === "ambiguous" ? "delivery_unconfirmed" : failure.code,
    message: failure.message,
    providerCode: failure.providerCode,
    source,
    at: new Date().toISOString(),
  };
}

/** Splits text at the platform's limit, preferring line and word breaks. */
export function splitMetaText(text: string, max: number): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const cut = Math.max(window.lastIndexOf("\n"), window.lastIndexOf(" "));
    const end = cut > max / 2 ? cut : max;
    parts.push(rest.slice(0, end).trimEnd());
    rest = rest.slice(end).trimStart();
  }
  if (rest.length > 0) parts.push(rest);
  return parts;
}

/** A flow reply's quick replies (issue #494), within Meta's limits. */
function quickRepliesFor(
  metadata: Record<string, unknown> | null,
): MetaQuickReply[] {
  return quickRepliesOf(metadata)
    .slice(0, MAX_QUICK_REPLIES)
    .map((reply, index) => ({
      title: reply.label.slice(0, MAX_QUICK_REPLY_TITLE_CHARS),
      payload: `qr:${index}`,
    }));
}

async function sendReply(
  client: MetaClient,
  token: string,
  target: { pageId: string; recipientId: string; platform: MetaPlatform },
  reply: { content: string; metadata: Record<string, unknown> | null },
): Promise<MetaResult<{ messageId: string }>> {
  const parts = splitMetaText(reply.content, META_TEXT_LIMITS[target.platform]);
  const quickReplies = quickRepliesFor(reply.metadata);
  let result: MetaResult<{ messageId: string }> = metaFailure(
    "permanent",
    "empty_message",
    "Nothing to send",
  );
  for (const [index, text] of parts.entries()) {
    const last = index === parts.length - 1;
    result = await client.sendText(token, {
      pageId: target.pageId,
      recipientId: target.recipientId,
      text,
      ...(last && quickReplies.length ? { quickReplies } : {}),
    });
    // Earlier parts already reached the customer: a plain retry would send
    // them twice, so staff must accept that risk (`delivery_unconfirmed`).
    if (!result.ok)
      return index > 0 ? { ...result, kind: "ambiguous" } : result;
  }
  return result;
}

/** Metadata of a failed reply: its error, and the claim released. */
const failWith = (error: MetaDeliveryError) =>
  sql`(coalesce(${message.metadata}, '{}'::jsonb) - 'meta') || jsonb_build_object('deliveryError', ${JSON.stringify(error)}::jsonb, 'meta', coalesce(${message.metadata} -> 'meta', '{}'::jsonb) - 'sendingAt')`;

const unclaimed = sql`(${message.metadata} -> 'meta' ->> 'sendingAt') is null`;

/**
 * Pushes the conversation's pending replies when it is a Messenger or
 * Instagram thread (false otherwise, nothing done). Replies of a
 * disconnected Page fail as `channel_disconnected`; outside the 24-hour
 * window they fail as `outside_service_window`.
 */
export async function deliverPendingMetaReplies(input: {
  workspaceId: string;
  conversationId: string;
}): Promise<boolean> {
  const [conv] = await db
    .select({
      id: conversation.id,
      channel: conversation.channel,
      visitorId: conversation.visitorId,
    })
    .from(conversation)
    .where(
      and(
        eq(conversation.id, input.conversationId),
        eq(conversation.workspaceId, input.workspaceId),
      ),
    )
    .limit(1);
  if (!conv || !isMetaChannel(conv.channel)) return false;

  const outbound = and(
    eq(message.conversationId, conv.id),
    inArray(message.senderType, ["agent", "human"]),
    eq(message.deliveryStatus, "pending"),
    // An appointment notice sent by email is the email outbox's to deliver.
    sql`coalesce(${message.metadata} -> 'appointmentNotice' -> 'outcome' ->> 'deliveredTo', '') <> 'email'`,
  );
  const failAll = (failure: Omit<MetaFailure, "ok">) =>
    db
      .update(message)
      .set({
        deliveryStatus: "failed",
        metadata: failWith(deliveryError(failure, "system")),
      })
      .where(and(outbound, unclaimed));

  const staleBefore = new Date(Date.now() - STALE_CLAIM_MS).toISOString();
  await db
    .update(message)
    .set({
      deliveryStatus: "failed",
      metadata: failWith(
        deliveryError(
          {
            kind: "ambiguous",
            code: "delivery_unconfirmed",
            message: "The send was interrupted; Meta may have shown it",
            providerCode: null,
          },
          "system",
        ),
      ),
    })
    .where(
      and(
        outbound,
        sql`(${message.metadata} -> 'meta' ->> 'sendingAt') < ${staleBefore}`,
      ),
    );

  const thread = parseMetaThreadKey(conv.visitorId);
  const [channel] =
    thread && thread.platform === conv.channel
      ? await db
          .select()
          .from(metaChannel)
          .where(
            and(
              eq(metaChannel.id, thread.channelId),
              eq(metaChannel.workspaceId, input.workspaceId),
            ),
          )
          .limit(1)
      : [];
  const token =
    channel && channel.status !== "disabled" ? decryptPageToken(channel) : null;
  if (!thread || !channel || !token) {
    await failAll({
      kind: "permanent",
      code: "channel_disconnected",
      message: "The Page of this conversation is disconnected",
      providerCode: null,
    });
    return true;
  }
  const client = getMetaClient(channel);
  if ("ok" in client) {
    await failAll(client);
    return true;
  }

  const state = await getMetaThreadState(db, input.workspaceId, conv.id);
  if (!state?.windowOpen) {
    await failAll({
      kind: "permanent",
      code: "outside_service_window",
      message: "Meta's 24-hour reply window has closed",
      providerCode: null,
    });
    return true;
  }

  const replies = await db
    .select({
      id: message.id,
      content: message.content,
      metadata: message.metadata,
    })
    .from(message)
    .where(and(outbound, unclaimed))
    .orderBy(asc(message.createdAt), asc(message.id))
    .limit(MAX_REPLIES_PER_PUSH);

  const target = {
    pageId: channel.pageId,
    recipientId: thread.recipientId,
    platform: thread.platform,
  };
  for (const reply of replies) {
    const sendingAt = new Date().toISOString();
    const claimed = await db
      .update(message)
      .set({
        metadata: sql`coalesce(${message.metadata}, '{}'::jsonb) || jsonb_build_object('meta', coalesce(${message.metadata} -> 'meta', '{}'::jsonb) || jsonb_build_object('sendingAt', ${sendingAt}::text))`,
      })
      .where(and(eq(message.id, reply.id), outbound, unclaimed))
      .returning({ id: message.id });
    if (claimed.length === 0) continue;

    const result = await sendReply(client, token, target, reply);
    const settled = and(
      eq(message.id, reply.id),
      eq(message.deliveryStatus, "pending"),
    );
    if (result.ok) {
      const sent = {
        messageId: result.value.messageId,
        sentAt: new Date().toISOString(),
      };
      await db
        .update(message)
        .set({
          deliveryStatus: "sent",
          metadata: sql`(coalesce(${message.metadata}, '{}'::jsonb) - 'deliveryError') || jsonb_build_object('meta', (coalesce(${message.metadata} -> 'meta', '{}'::jsonb) - 'sendingAt') || ${JSON.stringify(sent)}::jsonb)`,
        })
        .where(settled);
    } else {
      logger.warn(
        { messageId: reply.id, code: result.code, kind: result.kind },
        "Meta reply could not be sent",
      );
      await db
        .update(message)
        .set({
          deliveryStatus: "failed",
          metadata: failWith(deliveryError(result, "send")),
        })
        .where(settled);
    }
  }
  return true;
}

/** Clears a failed reply's error and claim so the next push re-sends it. */
export function resetMetaDelivery() {
  return sql`(coalesce(${message.metadata}, '{}'::jsonb) - 'deliveryError') || jsonb_build_object('meta', coalesce(${message.metadata} -> 'meta', '{}'::jsonb) - 'sendingAt')`;
}
