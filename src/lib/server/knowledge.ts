import "server-only";
import { db } from "@/lib/db";
import { HttpError } from "./http";
import { planOf } from "@/lib/plans";
import { getOrgAgent } from "./agent-utils";
import { ingestSource } from "./ingest";
import { audit, AUDIT_ACTIONS } from "./audit";
import { emitAnalyticsEvent, isFirstOccurrence } from "./analytics-events";
import { API_ERROR_CODES, type KnowledgeSourceDTO } from "@/lib/types";
import { toKnowledgeDTO } from "./serialize";

/** Shared creation pipeline for all knowledge source types (quota → validate → persist → ingest). */
export async function createKnowledgeSource(params: {
  orgId: string;
  userId: string;
  userName: string;
  agentId?: string | null;
  type: string;
  title: string;
  text?: string;
  location?: string | null;
  sizeBytes?: number;
}): Promise<KnowledgeSourceDTO> {
  let agentId: string | null = null;
  if (params.agentId) {
    const agent = await getOrgAgent(params.orgId, params.agentId);
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);
    agentId = agent.id;
  }

  // Quota TOCTOU (audit r5): count-check + create run inside one transaction
  // (SQLite serializes writes) so N concurrent adds can't all read the same
  // count and overshoot the plan cap — same pattern as agents/route.ts POST,
  // duplicate, api-keys and webhooks. (Ordering note: an invalid agentId now
  // 404s before a full-cap 429 — both are 4xx, the agent error is actionable.)
  const source = await db.$transaction(async (tx) => {
    const org = await tx.organization.findUnique({ where: { id: params.orgId }, select: { plan: true } });
    const cap = planOf(org?.plan ?? "TRIAL").knowledgeSources;
    const usedSources = await tx.knowledgeSource.count({ where: { orgId: params.orgId, status: { not: "FAILED" } } });
    if (usedSources >= cap) {
      throw new HttpError(API_ERROR_CODES.QUOTA, `خطتك تسمح بـ ${cap} مصدر معرفة — قم بالترقية أو احذف مصدرًا`, 429);
    }
    return tx.knowledgeSource.create({
      data: {
        orgId: params.orgId,
        agentId,
        type: params.type,
        title: params.title.slice(0, 200),
        location: params.location ?? null,
        status: "PENDING",
        sizeBytes: params.sizeBytes ?? null,
      },
    });
  });

  await audit({ orgId: params.orgId, actorRef: params.userName, action: AUDIT_ACTIONS.KNOWLEDGE_ADD, resourceRef: source.id, metadata: { type: params.type, title: source.title } });

  // Funnel event (ISSUE-110 phase 7): the org's first knowledge source is the
  // "add knowledge" step of the product journey (first_source_added).
  if (await isFirstOccurrence(params.orgId, "first_source_added")) {
    await emitAnalyticsEvent({ orgId: params.orgId, agentId, eventType: "first_source_added", entityRef: source.id });
  }

  // Ingest synchronously (sandbox scale) — small docs finish in ms, heavy ones surface FAILED with actionable message.
  try {
    await ingestSource(source.id, params.text ?? "", { sizeBytes: params.sizeBytes });
  } catch {
    // status already set to FAILED by ingestSource with a human-readable error
  }

  const fresh = await db.knowledgeSource.findUnique({ where: { id: source.id }, include: { _count: { select: { chunks: true } } } });
  return toKnowledgeDTO(fresh!);
}
