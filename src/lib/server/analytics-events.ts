import "server-only";
import { db } from "@/lib/db";

/**
 * Product funnel events (ISSUE-110 phase 7) — one write-through helper so every
 * funnel instrumentation point shares the same shape and the same failure
 * contract: analytics is observability, never load-bearing. A failed event
 * write must not break the request that carries it (signup, publish, takeover
 * …), so every emission is best-effort.
 *
 * Sandbox discipline (ISSUE-110 phase 1): PLAYGROUND callers must NOT emit —
 * the isolation suite pins "a directive-laden playground turn creates NO
 * analytics rows". Emission points therefore sit behind the same `isSandbox`
 * gates that already guard the live side effects (chat-engine) or live only on
 * live-only routes (publish, takeover, billing).
 *
 * Event taxonomy (schema.prisma AnalyticsEvent.eventType):
 *   conversation_started, message_sent, escalated, lead_created,
 *   appointment_requested          — pre-existing engine events
 *   signup_completed               — org created (single-step registration)
 *   first_source_added             — org's first knowledge source (0 → 1)
 *   source_processing_failed       — ingestion flipped a source to FAILED
 *   first_grounded_answer          — first cited live answer for the org
 *   agent_published                — a publish that minted a NEW AgentVersion
 *   widget_installed               — org's first widget session from an embed
 *   first_live_conversation        — org's first live conversation (any live channel:
 *                                    WIDGET / WHATSAPP / API / EMAIL — see noteLiveConversationCreated)
 *   handoff_requested              — AI-initiated escalation (pairs w/ escalated)
 *   handoff_accepted               — staff takeover committed
 *   handoff_completed              — a human-handled thread resolved
 *   limit_reached                  — message-quota violation (429 path)
 *   upgrade_started                — paid-plan activation flow entered
 *   upgrade_completed              — paid plan applied (sandbox apply or webhook)
 */

export async function emitAnalyticsEvent(opts: {
  orgId: string;
  agentId?: string | null;
  eventType: string;
  entityRef?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.analyticsEvent.create({
      data: {
        orgId: opts.orgId,
        agentId: opts.agentId ?? null,
        eventType: opts.eventType,
        entityRef: opts.entityRef ?? null,
        metadata: opts.metadata ? JSON.stringify(opts.metadata) : null,
      },
    });
  } catch {
    // Best-effort by contract — never break the host request.
  }
}

/**
 * Org-scoped "first" detector for the first_* funnel events. Emit only when
 * this returns true — exactly-one-per-org semantics. The count+emit pair is
 * racy under concurrent org traffic (SQLite serializes writes; the worst case
 * is a duplicate first_* row, which count-based funnel reads tolerate).
 */
export async function isFirstOccurrence(orgId: string, eventType: string): Promise<boolean> {
  const n = await db.analyticsEvent.count({ where: { orgId, eventType } });
  return n === 0;
}

/** Channels whose conversation rows count as LIVE for the product funnels. */
const LIVE_CONVERSATION_CHANNELS = new Set(["WIDGET", "WHATSAPP", "API", "EMAIL"]);

/**
 * Live-conversation creation marker (final-audit fix): every conversation row
 * created on a LIVE channel emits `conversation_started`, and the org's FIRST
 * such row also emits `first_live_conversation` — the "first customer
 * conversation" journey step. Previously only the widget session route
 * emitted first_live_conversation, so WhatsApp-first and API-first orgs never
 * registered the step, and conversation_started had no live writer at all.
 *
 * Staff-side channels never count: PLAYGROUND is sandbox-isolated by contract
 * and WHATSAPP_SIM is the operator simulator. Best-effort by the module
 * contract — a funnel write must never fail the host request.
 */
export async function noteLiveConversationCreated(opts: {
  orgId: string;
  agentId?: string | null;
  conversationId: string;
  channel: string;
}): Promise<void> {
  if (!LIVE_CONVERSATION_CHANNELS.has(opts.channel)) return;
  try {
    await emitAnalyticsEvent({
      orgId: opts.orgId,
      agentId: opts.agentId ?? null,
      eventType: "conversation_started",
      entityRef: opts.conversationId,
    });
    if (await isFirstOccurrence(opts.orgId, "first_live_conversation")) {
      await emitAnalyticsEvent({
        orgId: opts.orgId,
        agentId: opts.agentId ?? null,
        eventType: "first_live_conversation",
        entityRef: opts.conversationId,
      });
    }
  } catch {
    // best-effort by contract — never break the host request
  }
}
