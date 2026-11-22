import "server-only";
import { db } from "@/lib/db";
import { runChatTurn } from "../chat-engine";
import { generateConversationSummary } from "../summary";
import { logWarn } from "../logger";
import {
  PermanentJobError,
  chatTurnPayloadSchema,
  conversationSummaryPayloadSchema,
} from "./types";

/**
 * ISSUE-126 (D38) — handler registry. At-least-once execution means EVERY
 * handler here must be idempotent; the two v1 handlers document their
 * idempotency law inline. Error EVENTS yielded by the chat engine (quota,
 * suspension, human-handling) are logged, not thrown — a job only retries on
 * THROWN errors (transport/DB/provider failures), matching the pre-126
 * drain semantics.
 */

/** WhatsApp/EMAIL AI-turn drain — the surface that motivated D38. */
async function handleChatTurn(payload: unknown): Promise<void> {
  const parsed = chatTurnPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new PermanentJobError(
      `chat.turn: malformed payload (${parsed.error.issues.length} zod issues)`,
    );
  }
  const p = parsed.data;

  // Idempotency pre-check (at-least-once → effectively-once for the wire):
  // if this provider message is already persisted AND an AI/AGENT reply
  // exists after it, an earlier attempt completed the whole turn — skip.
  // A visitor row WITHOUT a later reply is exactly the crash window D38
  // closes: fall through and let the engine's find-or-create resume the
  // turn without duplicating the visitor's message.
  const existing = await db.message.findFirst({
    where: { providerMessageId: p.waMessageId },
  });
  if (existing) {
    const answered = await db.message.findFirst({
      where: {
        conversationId: existing.conversationId,
        senderType: { in: ["AI", "AGENT"] },
        // gte (not gt): the turn's own reply can land in the SAME millisecond
        // as the visitor row (SQLite ms precision) — gt made a completed turn
        // look unanswered and re-ran it. WA threads carry no greeting insert
        // (whatsapp-thread.ts creates the row bare), so the only AI message
        // that can share the visitor's millisecond is the turn's own reply.
        createdAt: { gte: existing.createdAt },
      },
    });
    if (answered) return;
  }

  try {
    for await (const ev of runChatTurn({
      orgId: p.orgId,
      agentId: p.agentId,
      conversationId: p.conversationId,
      // WHATSAPP and EMAIL ride the identical durable-turn law — the payload's
      // validated channel is passed through verbatim (the engine's branch points
      // only special-case PLAYGROUND/WHATSAPP_SIM).
      channel: p.channel,
      message: p.message,
      contactId: p.contactId,
      visitorId: null,
      waMessageId: p.waMessageId,
      stream: false,
    })) {
      if (ev.type === "error") {
        logWarn("[job:chat.turn] turn error", { code: ev.code, message: ev.message });
      }
    }
  } catch (err) {
    // A concurrent execution of the same provider message raced the
    // providerMessageId unique — the winner is generating; this execution
    // is redundant, not failed.
    if ((err as { code?: string })?.code === "P2002") return;
    throw err; // transient (provider/DB) → retry with backoff
  }
}

/** Takeover handoff summary — enqueued INSIDE the takeover transaction. */
async function handleConversationSummary(payload: unknown): Promise<void> {
  const parsed = conversationSummaryPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new PermanentJobError(
      `conversation.summary: malformed payload (${parsed.error.issues.length} zod issues)`,
    );
  }
  // Org-scoped existence check: retention may have deleted the conversation
  // while the job sat queued — summarizing nothing is a clean no-op, and a
  // foreign-org id (hand-corrupted payload) must never be summarized.
  const conv = await db.conversation.findFirst({
    where: { id: parsed.data.conversationId, orgId: parsed.data.orgId },
    select: { id: true },
  });
  if (!conv) return;
  // Idempotent by construction: the generator ends in a single UPDATE of
  // aiSummary/aiSummaryAt — a retry just refreshes the same field.
  await generateConversationSummary(conv.id);
}

export const JOB_HANDLERS: Record<string, (payload: unknown) => Promise<void>> = {
  "chat.turn": handleChatTurn,
  "conversation.summary": handleConversationSummary,
};
