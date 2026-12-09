/**
 * Telegram outbound (issue #522): pushes a Telegram conversation's
 * `pending` agent and staff replies to the customer's chat, oldest first.
 *
 * Each reply is claimed before it is sent (`metadata.telegram.sendingAt`),
 * so concurrent pushes send it once, then settled `sent` (with Telegram's
 * message id) or `failed` (with `metadata.deliveryError`, the shape the
 * inbox shows and retries). Telegram has no idempotency key: a send whose
 * outcome is unknown (timeout, a claim whose process died) is never re-sent
 * automatically; it fails as `delivery_unconfirmed` for staff to retry.
 *
 * Staff replies may carry Telegram extras in `metadata.telegram`: an
 * `imageUrl` (sent as a photo, the content as its caption) and `buttons`
 * (an inline keyboard; a press comes back as a `callback_query`).
 */
import { and, asc, eq, inArray, sql } from "@workspace/db";
import {
  conversation,
  dbClockUtc,
  message,
  telegramChannel,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";

// Not from ./parse: that pulls the WhatsApp service (and its HTTP
// middleware) into the worker bundle, which only needs the push.
import { quickRepliesOf } from "../../chat/quick-replies";
import { getTelegramClient, MAX_TELEGRAM_TEXT_CHARS } from "./client";
import { decryptBotToken } from "./secrets";

import type { AuditTx } from "../../audit/service";
import type { TelegramClient, TelegramFailure, TelegramResult } from "./client";

const THREAD_KEY = /^tg:([A-Za-z0-9_-]+):(\d+)$/;
/** A claim older than this belongs to a push that died mid-send. */
const STALE_CLAIM_MS = 2 * 60 * 1000;
const MAX_REPLIES_PER_PUSH = 20;
/** An appointment notice not pushed by then is outdated (#561). */
const NOTICE_MAX_AGE_HOURS = 24;

/** Inline keyboard limits kept by staff replies (Telegram allows more). */
export const MAX_TELEGRAM_BUTTONS = 8;
export const MAX_TELEGRAM_BUTTON_CHARS = 40;

/** Stored on `message.metadata.deliveryError` for a failed send. */
export interface TelegramDeliveryError {
  code: string;
  message: string;
  providerCode: number | null;
  source: "send" | "system";
  at: string;
}

/** Staff extras kept on `message.metadata.telegram`. */
export interface TelegramReplyExtras {
  imageUrl?: string;
  buttons?: string[];
}

function deliveryError(
  failure: Pick<TelegramFailure, "code" | "message" | "providerCode" | "kind">,
  source: TelegramDeliveryError["source"],
): TelegramDeliveryError {
  return {
    // Telegram may have shown it: staff must accept the duplicate risk.
    code: failure.kind === "ambiguous" ? "delivery_unconfirmed" : failure.code,
    message: failure.message,
    providerCode: failure.providerCode,
    source,
    at: new Date().toISOString(),
  };
}

function readExtras(metadata: Record<string, unknown> | null) {
  const details = metadata?.telegram as Record<string, unknown> | undefined;
  const imageUrl =
    typeof details?.imageUrl === "string" ? details.imageUrl : undefined;
  const staffButtons = Array.isArray(details?.buttons)
    ? details.buttons.filter((b): b is string => typeof b === "string")
    : [];
  // A flow reply's quick replies (issue #494): the press comes back as the
  // label, which the flow matches.
  const buttons = staffButtons.length
    ? staffButtons
    : quickRepliesOf(metadata).map((reply) => reply.label);
  return {
    imageUrl,
    // The press answers with `b:<index>`; its label is read back from the
    // message Telegram returns with the press.
    buttons: buttons.slice(0, MAX_TELEGRAM_BUTTONS).map((text, index) => ({
      text,
      callbackData: `b:${index}`,
    })),
  };
}

/** Splits text at Telegram's limit, preferring line and word breaks. */
export function splitTelegramText(
  text: string,
  max = MAX_TELEGRAM_TEXT_CHARS,
): string[] {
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

async function sendReply(
  client: TelegramClient,
  token: string,
  chatId: string,
  reply: { content: string; metadata: Record<string, unknown> | null },
): Promise<TelegramResult<{ messageId: number }>> {
  const { imageUrl, buttons } = readExtras(reply.metadata);
  if (imageUrl) {
    return client.sendPhoto(token, {
      chatId,
      photoUrl: imageUrl,
      caption: reply.content.trim() || undefined,
      buttons,
    });
  }
  const parts = splitTelegramText(reply.content);
  let result: TelegramResult<{ messageId: number }> = {
    ok: false,
    kind: "permanent",
    code: "empty_message",
    message: "Nothing to send",
    providerCode: null,
  };
  for (const [index, text] of parts.entries()) {
    const last = index === parts.length - 1;
    result = await client.sendMessage(token, {
      chatId,
      text,
      ...(last ? { buttons } : {}),
    });
    if (!result.ok) break;
  }
  return result;
}

/** Metadata of a failed reply: its error, and the claim released. */
const failWith = (error: TelegramDeliveryError) =>
  sql`(coalesce(${message.metadata}, '{}'::jsonb) - 'telegram') || jsonb_build_object('deliveryError', ${JSON.stringify(error)}::jsonb, 'telegram', coalesce(${message.metadata} -> 'telegram', '{}'::jsonb) - 'sendingAt')`;

const unclaimed = sql`(${message.metadata} -> 'telegram' ->> 'sendingAt') is null`;

const systemFailure = (code: string, text: string) =>
  failWith(
    deliveryError(
      { kind: "permanent", code, message: text, providerCode: null },
      "system",
    ),
  );

/**
 * Fails an appointment's Telegram notices still waiting for a push (#561):
 * a newer staff action replaced them, so the customer never hears an
 * outdated one. A notice a push already claimed is left to that push.
 */
export async function supersedeTelegramNotices(
  tx: AuditTx,
  input: { conversationId: string; appointmentRequestId: string },
) {
  await tx
    .update(message)
    .set({
      deliveryStatus: "failed",
      metadata: systemFailure(
        "superseded",
        "A newer appointment notice replaced it",
      ),
    })
    .where(
      and(
        eq(message.conversationId, input.conversationId),
        eq(message.deliveryStatus, "pending"),
        unclaimed,
        sql`${message.metadata} -> 'appointmentNotice' ->> 'appointmentRequestId' = ${input.appointmentRequestId}`,
        sql`${message.metadata} -> 'appointmentNotice' ->> 'channel' = 'telegram'`,
      ),
    );
}

/**
 * Pushes the conversation's pending replies when it is a Telegram thread
 * (false otherwise, nothing done). Replies of a disconnected bot fail as
 * `channel_disconnected`.
 */
export async function deliverPendingTelegramReplies(input: {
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
  if (!conv || conv.channel !== "telegram") return false;

  const outbound = and(
    eq(message.conversationId, conv.id),
    inArray(message.senderType, ["agent", "human"]),
    eq(message.deliveryStatus, "pending"),
    // An appointment notice sent by email is the email outbox's to deliver.
    sql`coalesce(${message.metadata} -> 'appointmentNotice' -> 'outcome' ->> 'deliveredTo', '') <> 'email'`,
  );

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
            message: "The send was interrupted; Telegram may have shown it",
            providerCode: null,
          },
          "system",
        ),
      ),
    })
    .where(
      and(
        outbound,
        sql`(${message.metadata} -> 'telegram' ->> 'sendingAt') < ${staleBefore}`,
      ),
    );

  // An appointment notice left pending for a day is outdated: not sent.
  await db
    .update(message)
    .set({
      deliveryStatus: "failed",
      metadata: systemFailure(
        "stale_pending",
        "The appointment notice was not sent in time",
      ),
    })
    .where(
      and(
        outbound,
        unclaimed,
        sql`${message.metadata} ? 'appointmentNotice'`,
        sql`${message.createdAt} < ${dbClockUtc()} - make_interval(hours => ${NOTICE_MAX_AGE_HOURS})`,
      ),
    );

  const thread = THREAD_KEY.exec(conv.visitorId);
  const [channel] = thread
    ? await db
        .select()
        .from(telegramChannel)
        .where(
          and(
            eq(telegramChannel.id, thread[1]!),
            eq(telegramChannel.workspaceId, input.workspaceId),
          ),
        )
        .limit(1)
    : [];
  const token =
    channel && channel.status !== "disabled" ? decryptBotToken(channel) : null;
  if (!thread || !token) {
    await db
      .update(message)
      .set({
        deliveryStatus: "failed",
        metadata: failWith(
          deliveryError(
            {
              kind: "permanent",
              code: "channel_disconnected",
              message: "The Telegram bot of this chat is disconnected",
              providerCode: null,
            },
            "system",
          ),
        ),
      })
      .where(and(outbound, unclaimed));
    return true;
  }
  const chatId = thread[2]!;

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

  const client = getTelegramClient();
  for (const reply of replies) {
    const sendingAt = new Date().toISOString();
    const claimed = await db
      .update(message)
      .set({
        metadata: sql`coalesce(${message.metadata}, '{}'::jsonb) || jsonb_build_object('telegram', coalesce(${message.metadata} -> 'telegram', '{}'::jsonb) || jsonb_build_object('sendingAt', ${sendingAt}::text))`,
      })
      .where(and(eq(message.id, reply.id), outbound, unclaimed))
      .returning({ id: message.id });
    if (claimed.length === 0) continue;

    const result = await sendReply(client, token, chatId, reply);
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
          metadata: sql`(coalesce(${message.metadata}, '{}'::jsonb) - 'deliveryError') || jsonb_build_object('telegram', (coalesce(${message.metadata} -> 'telegram', '{}'::jsonb) - 'sendingAt') || ${JSON.stringify(sent)}::jsonb)`,
        })
        .where(settled);
    } else {
      logger.warn(
        { messageId: reply.id, code: result.code, kind: result.kind },
        "Telegram reply could not be sent",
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
export function resetTelegramDelivery() {
  return sql`(coalesce(${message.metadata}, '{}'::jsonb) - 'deliveryError') || jsonb_build_object('telegram', coalesce(${message.metadata} -> 'telegram', '{}'::jsonb) - 'sendingAt')`;
}
