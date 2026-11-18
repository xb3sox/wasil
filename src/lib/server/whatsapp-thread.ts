import "server-only";
import { db } from "@/lib/db";
import { noteLiveConversationCreated } from "./analytics-events";

/**
 * WhatsApp conversation continuity (webhook + simulator).
 *
 * Every inbound WhatsApp message used to call `runChatTurn` WITHOUT a
 * conversationId, so the engine's fallback-create path spawned a NEW
 * conversation per message — one customer chat became dozens of inbox threads.
 * Resolve the contact's most recent still-open thread (any non-RESOLVED
 * status: AI_HANDLING / ESCALATED / HUMAN_HANDLING / WAITING / legacy OPEN)
 * for the same channel, or create one once per contact — mirroring the widget
 * session route. RESOLVED threads are deliberately excluded: a resolved
 * conversation gets a fresh thread (and the engine reopens AI-handled ones
 * when a conversationId IS passed, which this helper never does for them).
 */
// R3 (DB-3): keyed locks for WhatsApp thread RESOLUTION — the turn mutex
// below only serializes turns on an existing thread id, not the find-or-create.
const threadLocks = new Map<string, Promise<void>>();

export async function resolveWhatsAppConversation(params: {
  orgId: string;
  agentId: string;
  contactId: string;
  channel: "WHATSAPP" | "WHATSAPP_SIM";
}): Promise<string> {
  // R3 (DB-3): two concurrent deliveries from the same contact with no open
  // thread both missed findFirst and both created — the contact's history
  // split across two threads. The turn mutex (below) only serializes turns on
  // an EXISTING thread id, so thread RESOLUTION gets its own keyed lock —
  // same single-process posture (D18).
  const { orgId, agentId, contactId, channel } = params;
  const lockKey = `wa-thread:${orgId}:${channel}:${contactId}`;
  const prev = threadLocks.get(lockKey) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((res) => {
    release = res;
  });
  threadLocks.set(lockKey, gate);
  try {
    await prev.catch(() => {});
    const open = await db.conversation.findFirst({
      where: { orgId, contactId, channel, status: { not: "RESOLVED" } },
      orderBy: { lastMessageAt: "desc" },
      select: { id: true },
    });
    if (open) return open.id;
    const created = await db.conversation.create({
      data: { orgId, agentId, contactId, channel, status: "AI_HANDLING", handlingMode: "AI" },
    });
    // Funnel truth (final-audit fix): a WHATSAPP row created here is the
    // org's possible first_live_conversation (the widget session route used
    // to be the only emitter). WHATSAPP_SIM is filtered inside the helper —
    // the operator simulator never counts as a customer conversation.
    await noteLiveConversationCreated({ orgId, agentId, conversationId: created.id, channel });
    return created.id;
  } finally {
    release();
    if (threadLocks.get(lockKey) === gate) threadLocks.delete(lockKey);
  }
}
