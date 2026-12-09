/**
 * Reply collision check (issue #517): two staff never answer the same
 * customer by accident.
 */
import { and, eq, sql } from "@workspace/db";
import { message } from "@workspace/db/schema";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import type { AuditTx } from "../audit/service";

/** What the replying staff member had seen when they wrote their reply. */
export interface ReplyCollisionCheck {
  /** Newest message when they opened the thread; without it nothing is checked. */
  seenThroughMessageId?: string;
  /** They saw the warning and send anyway. */
  acceptCollision?: boolean;
}

/**
 * A reply by anyone else (a teammate, or an agent of an external inbox)
 * stored after the message the sender had seen makes the send a 409
 * `inbox.reply_collision` until they confirm. Called under the conversation
 * row lock every reply takes, so of two concurrent replies the second always
 * sees the first.
 */
export async function assertNoReplyCollision(
  tx: AuditTx,
  input: { conversationId: string; userId: string },
  check: ReplyCollisionCheck,
) {
  const seenId = check.seenThroughMessageId;
  if (!seenId || check.acceptCollision) return;
  const [seen] = await tx
    .select({ createdAt: sql<string>`${message.createdAt}::text` })
    .from(message)
    .where(
      and(
        eq(message.id, seenId),
        eq(message.conversationId, input.conversationId),
      ),
    )
    .limit(1);
  if (!seen) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.not_found",
      message: "Message not found",
    });
  }
  const [later] = await tx
    .select({ id: message.id })
    .from(message)
    .where(
      and(
        eq(message.conversationId, input.conversationId),
        eq(message.senderType, "human"),
        sql`${message.senderRef} is distinct from ${input.userId}`,
        sql`(${message.createdAt}, ${message.id}) > (${seen.createdAt}::timestamp, ${seenId})`,
      ),
    )
    .limit(1);
  if (later) {
    throw new HttpException(HttpStatusCode.CONFLICT, {
      code: "inbox.reply_collision",
      message: "Someone else replied after you opened this conversation",
    });
  }
}
