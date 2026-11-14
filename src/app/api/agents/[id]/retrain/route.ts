import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getOrgAgent } from "@/lib/server/agent-utils";
import { ingestSource, fetchPublicPage } from "@/lib/server/ingest";
import { audit } from "@/lib/server/audit";
import { rateLimit } from "@/lib/server/ratelimit";
import { API_ERROR_CODES } from "@/lib/types";

/**
 * Rebuild the ingestable text for a PENDING/FAILED source, mirroring
 * POST /api/knowledge/[id]/reprocess exactly:
 *  - URL sources are re-extracted from their stored location (SSRF-guarded
 *    public fetch via fetchPublicPage);
 *  - every other type is rebuilt from its stored chunks — chunkText overlaps
 *    consecutive chunks by up to 100 chars, so naive joining would grow the
 *    text on every reprocess: strip each chunk's repeated head when it matches
 *    the predecessor's tail (trim-tolerant fallback lengths).
 * Returns "" when nothing is recoverable (e.g. a TEXT/FAQ source that was
 * added while auto-retrain was OFF and therefore never had chunks stored —
 * the raw text is not persisted by design).
 */
async function recoverSourceText(source: { id: string; type: string; location: string | null }): Promise<string> {
  if (source.type === "URL" && source.location) {
    const page = await fetchPublicPage(source.location);
    return page.text;
  }
  const oldChunks = await db.knowledgeChunk.findMany({ where: { sourceId: source.id }, orderBy: { idx: "asc" } });
  const parts: string[] = [];
  for (const c of oldChunks) {
    let piece = c.content;
    const prev = parts[parts.length - 1];
    if (prev) {
      for (const n of [100, 80, 60, 40]) {
        if (prev.length >= n && piece.startsWith(prev.slice(-n))) {
          piece = piece.slice(n);
          break;
        }
      }
    }
    parts.push(piece);
  }
  return parts.join("\n");
}

/**
 * POST /api/agents/[id]/retrain — Chatbase-parity manual retrain.
 * Reprocesses every PENDING (e.g. added while auto-retrain was off) and
 * FAILED knowledge source of this agent through the same ingest pipeline the
 * per-source reprocess route uses. Sequential on purpose (sandbox scale);
 * one bad source must never abort the remaining ones. Returns how many
 * sources ended up indexed successfully.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    // Same expensive-work budget as the sibling add/reprocess routes
    // (outbound fetches per URL source + full re-ingest each).
    const rl = rateLimit(`kadd:${ctx.userId}`, 20, 60_000);
    if (!rl.ok) throw new HttpError(API_ERROR_CODES.RATE_LIMIT, "عدد كبير من العمليات — انتظر قليلًا", 429);
    const { id } = await params;
    // Org-scoped agent resolution — identical to GET /api/agents/[id].
    const agent = await getOrgAgent(ctx.orgId, id);
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);

    const sources = await db.knowledgeSource.findMany({
      // orgId guard is belt-and-braces on top of the agent FK — matches the
      // tenant check the per-source reprocess route performs.
      where: { agentId: id, orgId: ctx.orgId, status: { in: ["PENDING", "FAILED"] } },
    });

    let processed = 0;
    for (const source of sources) {
      try {
        const text = await recoverSourceText(source);
        if (!text || text.length < 10) {
          // Nothing recoverable (PENDING TEXT/FAQ with no stored chunks) —
          // surface the same guidance /knowledge/[id]/reprocess gives, so the
          // table explains why instead of silently doing nothing forever.
          await db.knowledgeSource.update({
            where: { id: source.id },
            data: { status: "FAILED", error: "لا يوجد محتوى مخزن لإعادة المعالجة — أضف المصدر من جديد" },
          });
          continue;
        }
        await ingestSource(source.id, text);
        processed += 1;
      } catch {
        // Ingest failure already flips the source to FAILED with a readable
        // error (persisted by ingestSource) — keep retraining the rest.
      }
    }

    await audit({ orgId: ctx.orgId, actorRef: ctx.userId, action: "agent.retrain", resourceRef: id, metadata: { processed } }).catch(() => {});

    return jsonOk({ ok: true, processed });
  } catch (e) {
    return handleApiError(e);
  }
}
