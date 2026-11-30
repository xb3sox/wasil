/**
 * Operator view of WhatsApp sends that did not complete (issue #143).
 *
 * Driven by the MESSAGE, not the send job: a job is `done` once Meta accepted
 * the request, and a later `failed` status webhook fails the message without
 * touching the job; a send refused by policy (window, opt-out) or expired
 * (`stale_pending`) has no job at all. Listed:
 * - `failed` outbound WhatsApp messages (replayable through the inbox retry
 *   endpoint, which keeps its duplicate-risk confirmation);
 * - `pending` ones, aged on the send's own clock (so a fresh replay of an
 *   old message is not listed): in backoff after a refused attempt
 *   (`retrying`), sent with an ambiguous outcome for over `STUCK_AFTER_MS`
 *   and awaiting Meta's status (`awaiting_confirmation`, settled by the
 *   webhook or the sweeper; never replayable), or due/unqueued for over
 *   `STUCK_AFTER_MS` (`queued`).
 * Scoped to one workspace; recent messages only, newest first, bounded.
 */
import { and, desc, eq, inArray, isNull, or, sql } from "@workspace/db";
import {
  contact,
  conversation,
  message,
  whatsappSendJob,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { templatePayloadOf } from "./outbox";
import { getWhatsAppThreadState, parseWhatsAppThreadKey } from "./window";

export const STUCK_AFTER_MS = 2 * 60_000;
export const STUCK_LOOKBACK_MS = 7 * 24 * 60 * 60_000;
export const STUCK_LIST_LIMIT = 25;
const PREVIEW_CHARS = 140;

export type StuckSendState =
  | "failed"
  | "unconfirmed"
  | "retrying"
  | "awaiting_confirmation"
  | "queued";

export interface StuckSend {
  messageId: string;
  conversationId: string;
  connectionId: string | null;
  contactPhone: string | null;
  senderType: "agent" | "human";
  state: StuckSendState;
  errorCode: string | null;
  isTemplate: boolean;
  preview: string;
  attempts: number;
  createdAt: Date;
  /** The thread's current rules, so the UI offers a replay only when allowed. */
  windowOpen: boolean;
  optedOut: boolean;
}

/** Pure: what the operator sees for one message and its job. */
export function stuckSendState(input: {
  deliveryStatus: string;
  errorCode: string | null;
  jobStatus: string | null;
  attempts: number | null;
}): StuckSendState {
  if (input.deliveryStatus === "failed") {
    return input.errorCode === "delivery_unconfirmed"
      ? "unconfirmed"
      : "failed";
  }
  if (input.jobStatus === "sending") return "awaiting_confirmation";
  if (input.jobStatus === "queued" && (input.attempts ?? 0) > 0)
    return "retrying";
  return "queued";
}

const ago = (ms: number) =>
  sql`now() - make_interval(secs => ${Math.ceil(ms / 1000)})`;

export async function listStuckWhatsAppSends(
  workspaceId: string,
): Promise<StuckSend[]> {
  const rows = await db
    .select({
      messageId: message.id,
      conversationId: message.conversationId,
      senderType: message.senderType,
      deliveryStatus: message.deliveryStatus,
      content: message.content,
      metadata: message.metadata,
      createdAt: message.createdAt,
      errorCode: sql<
        string | null
      >`${message.metadata} -> 'deliveryError' ->> 'code'`,
      visitorId: conversation.visitorId,
      contactPhone: contact.phone,
      jobStatus: whatsappSendJob.status,
      attempts: whatsappSendJob.attempts,
    })
    .from(message)
    .innerJoin(conversation, eq(conversation.id, message.conversationId))
    .leftJoin(
      contact,
      and(
        eq(contact.id, conversation.contactId),
        eq(contact.workspaceId, conversation.workspaceId),
      ),
    )
    .leftJoin(
      whatsappSendJob,
      and(
        eq(whatsappSendJob.messageId, message.id),
        eq(whatsappSendJob.workspaceId, conversation.workspaceId),
      ),
    )
    .where(
      and(
        eq(conversation.workspaceId, workspaceId),
        eq(conversation.channel, "whatsapp"),
        inArray(message.senderType, ["agent", "human"]),
        sql`${message.createdAt} > ${ago(STUCK_LOOKBACK_MS)}`,
        or(
          eq(message.deliveryStatus, "failed"),
          and(
            eq(message.deliveryStatus, "pending"),
            or(
              and(
                eq(whatsappSendJob.status, "sending"),
                sql`${whatsappSendJob.startedAt} < ${ago(STUCK_AFTER_MS)}`,
              ),
              and(
                eq(whatsappSendJob.status, "queued"),
                or(
                  sql`${whatsappSendJob.attempts} > 0`,
                  sql`${whatsappSendJob.nextAttemptAt} < ${ago(STUCK_AFTER_MS)}`,
                ),
              ),
              and(
                isNull(whatsappSendJob.id),
                sql`${message.createdAt} < ${ago(STUCK_AFTER_MS)}`,
              ),
            ),
          ),
        ),
      ),
    )
    .orderBy(desc(message.createdAt), desc(message.id))
    .limit(STUCK_LIST_LIMIT);

  // Current window and consent per thread (sequential: bounded, admin-only).
  const states = new Map<
    string,
    Awaited<ReturnType<typeof getWhatsAppThreadState>>
  >();
  for (const row of rows) {
    if (!states.has(row.conversationId)) {
      states.set(
        row.conversationId,
        await getWhatsAppThreadState(db, workspaceId, row.conversationId),
      );
    }
  }

  return rows.map((row) => {
    const thread = states.get(row.conversationId) ?? null;
    return {
      messageId: row.messageId,
      conversationId: row.conversationId,
      connectionId: parseWhatsAppThreadKey(row.visitorId)?.connectionId ?? null,
      contactPhone: row.contactPhone,
      senderType: row.senderType === "human" ? "human" : "agent",
      state: stuckSendState(row),
      errorCode: row.errorCode,
      isTemplate: templatePayloadOf(row.metadata) !== null,
      preview: row.content.slice(0, PREVIEW_CHARS),
      attempts: row.attempts ?? 0,
      createdAt: row.createdAt,
      windowOpen: thread?.windowOpen ?? false,
      optedOut: thread?.optedOut ?? false,
    };
  });
}
