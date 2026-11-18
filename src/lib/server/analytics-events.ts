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
 *   first_live_conversation        — org's first non-sandbox conversation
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
