/**
 * Conversation handoff state machine (issue #54).
 *
 * The single owner of who answers a conversation. Every handling change goes
 * through `transitionConversation`, which locks the conversation row
 * (`SELECT ... FOR UPDATE`), checks the allowed-transition table, flips
 * `status` + `handling_mode`, and writes a `system` message plus an audit
 * entry in the same transaction. No in-memory locks: the Postgres row lock
 * serialises transitions, visitor-message ingest and AI-reply persistence
 * across every API instance.
 *
 * States (conversation.status):
 * - `active`          AI answers (handling_mode = ai)
 * - `waiting`         built-in handoff requested, no staff yet (AI paused)
 * - `human_handling`  a staff member took over (AI paused)
 * - `escalated`       an external provider (Chatwoot) owns the handoff (AI paused)
 * - `closed`          resolved; the next visitor message reopens it in AI mode
 *
 * In-flight race: an AI reply is persisted only through `withAiTurnGuard`,
 * which re-checks the state under the same row lock. A reply whose stream
 * finishes after a takeover/escalation/close committed is DISCARDED (never
 * stored, so it never reaches history, the inbox, the transcript or a widget
 * reload). Tokens already streamed live to that visitor cannot be recalled.
 */
import { and, eq, sql } from "@workspace/db";
import { conversation, message } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { recordAuditEvent } from "../audit/service";

import type { AuditTx } from "../audit/service";

export type ConversationStatus = (typeof conversation.$inferSelect)["status"];
export type HandlingMode = (typeof conversation.$inferSelect)["handlingMode"];

export const HANDOFF_TRANSITIONS = {
  /** Built-in handoff: visitor, model or rule asked for a human. */
  escalate: { from: ["active"], to: "waiting" },
  /** External provider (Chatwoot) owns the handoff. */
  external_escalate: { from: ["active"], to: "escalated" },
  /** A staff member takes the conversation (exactly one can win). */
  takeover: { from: ["active", "waiting"], to: "human_handling" },
  /** Staff (or the external provider) hands the conversation back to the AI. */
  resume_ai: { from: ["waiting", "human_handling", "escalated"], to: "active" },
  close: {
    from: ["active", "waiting", "human_handling", "escalated"],
    to: "closed",
  },
  /** A new visitor message on a resolved conversation. */
  reopen: { from: ["closed"], to: "active" },
} as const satisfies Record<
  string,
  { from: readonly ConversationStatus[]; to: ConversationStatus }
>;

export type HandoffEvent = keyof typeof HANDOFF_TRANSITIONS;

const SYSTEM_MESSAGES: Record<HandoffEvent, string> = {
  escalate: "Handoff requested: waiting for a teammate. AI replies paused.",
  external_escalate:
    "Handed off to the external support inbox. AI replies paused.",
  takeover: "A teammate took over the conversation. AI replies paused.",
  resume_ai: "AI replies resumed.",
  close: "Conversation resolved.",
  reopen: "Conversation reopened by a new visitor message. AI replies resumed.",
};

export function handlingModeFor(status: ConversationStatus): HandlingMode {
  return status === "active" || status === "closed" ? "ai" : "human";
}

/** The one definition of "the AI may answer this conversation". */
export function aiMayAnswer(row: {
  status: ConversationStatus;
  handlingMode: HandlingMode;
}): boolean {
  return row.status === "active" && row.handlingMode === "ai";
}

export function canTransition(
  from: ConversationStatus,
  event: HandoffEvent,
): boolean {
  return (HANDOFF_TRANSITIONS[event].from as readonly string[]).includes(from);
}

export class HandoffTransitionError extends HttpException {
  constructor(
    readonly event: HandoffEvent,
    readonly from: ConversationStatus,
  ) {
    super(HttpStatusCode.CONFLICT, {
      code: "conversation.invalid_transition",
      message: `Cannot ${event} a conversation that is ${from}`,
    });
  }
}

export interface HandoffActor {
  type: "user" | "system" | "webhook";
  id?: string | null;
}

export interface TransitionInput {
  workspaceId: string;
  conversationId: string;
  event: HandoffEvent;
  actor: HandoffActor;
  reason?: string;
  /** Extra conversation columns written with the transition. */
  patch?: Partial<
    Pick<typeof conversation.$inferInsert, "escalatedTo" | "leadCaptured">
  >;
}

function notFound(): HttpException {
  return new HttpException(HttpStatusCode.NOT_FOUND, {
    code: "error.not_found",
    message: "Conversation not found",
  });
}

async function lockConversation(
  tx: AuditTx,
  workspaceId: string,
  conversationId: string,
) {
  const [row] = await tx
    .select({
      status: conversation.status,
      handlingMode: conversation.handlingMode,
    })
    .from(conversation)
    .where(
      and(
        eq(conversation.id, conversationId),
        eq(conversation.workspaceId, workspaceId),
      ),
    )
    .limit(1)
    .for("update");
  return row;
}

async function applyLockedTransition(
  tx: AuditTx,
  input: TransitionInput,
  from: ConversationStatus,
): Promise<{ from: ConversationStatus; to: ConversationStatus }> {
  if (!canTransition(from, input.event)) {
    throw new HandoffTransitionError(input.event, from);
  }
  const to: ConversationStatus = HANDOFF_TRANSITIONS[input.event].to;
  const isEscalation =
    input.event === "escalate" || input.event === "external_escalate";

  await tx
    .update(conversation)
    .set({
      ...input.patch,
      status: to,
      handlingMode: handlingModeFor(to),
      lastMessageAt: sql`clock_timestamp()`,
      ...(input.event === "takeover"
        ? { assignedUserId: input.actor.id ?? null }
        : {}),
      ...(isEscalation ? { escalationReason: input.reason ?? null } : {}),
    })
    .where(
      and(
        eq(conversation.id, input.conversationId),
        eq(conversation.workspaceId, input.workspaceId),
      ),
    );

  await tx.insert(message).values({
    conversationId: input.conversationId,
    senderType: "system",
    senderRef: input.actor.type === "user" ? (input.actor.id ?? null) : null,
    content: SYSTEM_MESSAGES[input.event],
    createdAt: sql`clock_timestamp()`,
  });

  await recordAuditEvent(
    {
      workspaceId: input.workspaceId,
      actorType: input.actor.type,
      actorId: input.actor.id ?? null,
      action: `conversation.${input.event}`,
      resourceType: "conversation",
      resourceId: input.conversationId,
      diff: { from, to, reason: input.reason ?? null },
    },
    tx,
  );

  return { from, to };
}

/**
 * Applies one handoff transition atomically. Throws `HandoffTransitionError`
 * (409) for a transition the table does not allow and 404 when the
 * conversation is not in `workspaceId`.
 */
export async function transitionConversation(
  input: TransitionInput,
  tx?: AuditTx,
): Promise<{ from: ConversationStatus; to: ConversationStatus }> {
  const run = async (executor: AuditTx) => {
    const row = await lockConversation(
      executor,
      input.workspaceId,
      input.conversationId,
    );
    if (!row) throw notFound();
    return applyLockedTransition(executor, input, row.status);
  };
  return tx ? run(tx) : db.transaction(run);
}

/**
 * Stores a visitor message and decides — under the conversation row lock —
 * whether the AI answers it. A closed conversation is reopened in AI mode.
 * Every inbound message bumps `unread_count` and `last_message_at`.
 */
export async function recordVisitorMessage(input: {
  workspaceId: string;
  conversationId: string;
  content: string;
}): Promise<{
  messageId: string;
  status: ConversationStatus;
  aiAnswers: boolean;
}> {
  return db.transaction(async (tx) => {
    const row = await lockConversation(
      tx,
      input.workspaceId,
      input.conversationId,
    );
    if (!row) throw notFound();

    let state = row;
    if (row.status === "closed") {
      const { to } = await applyLockedTransition(
        tx,
        {
          workspaceId: input.workspaceId,
          conversationId: input.conversationId,
          event: "reopen",
          actor: { type: "system" },
        },
        row.status,
      );
      state = { status: to, handlingMode: handlingModeFor(to) };
    }

    const [saved] = await tx
      .insert(message)
      .values({
        conversationId: input.conversationId,
        senderType: "visitor",
        content: input.content,
        createdAt: sql`clock_timestamp()`,
      })
      .returning({ id: message.id });
    if (!saved) throw new Error("Failed to store visitor message");

    await tx
      .update(conversation)
      .set({
        unreadCount: sql`${conversation.unreadCount} + 1`,
        lastMessageAt: sql`clock_timestamp()`,
      })
      .where(eq(conversation.id, input.conversationId));

    return {
      messageId: saved.id,
      status: state.status,
      aiAnswers: aiMayAnswer(state),
    };
  });
}

/** Non-locking read: lets the chat pipeline skip a model call early. */
export async function isAiAnswering(
  workspaceId: string,
  conversationId: string,
): Promise<boolean> {
  const [row] = await db
    .select({
      status: conversation.status,
      handlingMode: conversation.handlingMode,
    })
    .from(conversation)
    .where(
      and(
        eq(conversation.id, conversationId),
        eq(conversation.workspaceId, workspaceId),
      ),
    )
    .limit(1);
  return Boolean(row && aiMayAnswer(row));
}

/**
 * Runs `write` (an AI-authored message insert) only if the AI still owns the
 * conversation, holding the row lock so a concurrent takeover either commits
 * first (write discarded, returns null) or waits until the write committed.
 */
export async function withAiTurnGuard<T>(
  input: { workspaceId: string; conversationId: string },
  write: (tx: AuditTx) => Promise<T>,
): Promise<T | null> {
  return db.transaction(async (tx) => {
    const row = await lockConversation(
      tx,
      input.workspaceId,
      input.conversationId,
    );
    if (!row || !aiMayAnswer(row)) return null;
    return write(tx);
  });
}
