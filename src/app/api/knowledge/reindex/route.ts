import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { reindexOrgStale } from "@/lib/server/ingest";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";

/**
 * POST /api/knowledge/reindex
 * Re-embeds every chunk in the active org stamped with an outdated
 * embeddingModel version (see EMBEDDING_MODEL in rag.ts). Idempotent and
 * a no-op when the retrieval engine is current. Admin-only.
 */
export async function POST() {
  try {
    const ctx = await requireAuth("ADMIN");
    const result = await reindexOrgStale(ctx.orgId);
    await audit({
      orgId: ctx.orgId,
      actorRef: ctx.userId,
      action: AUDIT_ACTIONS.KNOWLEDGE_REPROCESS,
      metadata: { reindex: true, ...result },
    }).catch(() => {});
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
