/**
 * WhatsApp threads: one per (connection, contact), so two business numbers
 * of one workspace never share history or handoff state. Shared by inbound
 * delivery (`service.ts`) and campaign sends (`campaigns.ts`), so a reply to
 * a campaign lands in the thread that holds the campaign message.
 */
import { and, desc, eq, gt, ne, or, sql } from "@workspace/db";
import { conversation } from "@workspace/db/schema";

import type { AuditTx } from "../audit/service";

/** A closed thread younger than this is continued (and reopened). */
export const THREAD_CONTINUITY_MS = 24 * 60 * 60 * 1000;

export function whatsappThreadKey(connectionId: string, contactId: string) {
  return `wa:${connectionId}:${contactId}`;
}

/**
 * The contact's thread on this connection and its agent: the latest one that
 * is still open, or closed less than 24h ago; otherwise a new one with
 * `newStatus`. A transaction-scoped advisory lock serialises concurrent
 * callers (inbound deliveries, campaign sends) on the same thread across
 * instances.
 */
export async function findOrCreateWhatsAppThread(
  tx: AuditTx,
  conn: { id: string; workspaceId: string; agentId: string },
  contactId: string,
  options: { newStatus?: "active" | "closed" } = {},
): Promise<{ id: string; created: boolean }> {
  const threadKey = whatsappThreadKey(conn.id, contactId);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${threadKey}))`);
  const continuityStart = new Date(Date.now() - THREAD_CONTINUITY_MS);
  const [open] = await tx
    .select({ id: conversation.id })
    .from(conversation)
    .where(
      and(
        eq(conversation.workspaceId, conn.workspaceId),
        eq(conversation.contactId, contactId),
        eq(conversation.visitorId, threadKey),
        eq(conversation.agentId, conn.agentId),
        eq(conversation.channel, "whatsapp"),
        or(
          ne(conversation.status, "closed"),
          gt(conversation.lastMessageAt, continuityStart),
        ),
      ),
    )
    .orderBy(desc(conversation.lastMessageAt))
    .limit(1);
  if (open) return { id: open.id, created: false };

  const [created] = await tx
    .insert(conversation)
    .values({
      workspaceId: conn.workspaceId,
      agentId: conn.agentId,
      contactId,
      visitorId: threadKey,
      channel: "whatsapp",
      status: options.newStatus ?? "active",
      handlingMode: "ai",
    })
    .returning({ id: conversation.id });
  if (!created) throw new Error("WhatsApp conversation could not be created");
  return { id: created.id, created: true };
}
