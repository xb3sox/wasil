import "server-only";
import { db } from "@/lib/db";
import { HttpError } from "./http";
import { getEntitlements } from "./usage";
import { getOrgAgent } from "./agent-utils";
import { ingestSource } from "./ingest";
import { audit, AUDIT_ACTIONS } from "./audit";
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
  const e = await getEntitlements(params.orgId);
  if (e.usedSources >= e.knowledgeSources) {
    throw new HttpError(API_ERROR_CODES.QUOTA, `خطتك تسمح بـ ${e.knowledgeSources} مصدر معرفة — قم بالترقية أو احذف مصدرًا`, 429);
  }

  let agentId: string | null = null;
  if (params.agentId) {
    const agent = await getOrgAgent(params.orgId, params.agentId);
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);
    agentId = agent.id;
  }

  const source = await db.knowledgeSource.create({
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

  await audit({ orgId: params.orgId, actorRef: params.userName, action: AUDIT_ACTIONS.KNOWLEDGE_ADD, resourceRef: source.id, metadata: { type: params.type, title: source.title } });

  // Ingest synchronously (sandbox scale) — small docs finish in ms, heavy ones surface FAILED with actionable message.
  try {
    await ingestSource(source.id, params.text ?? "", { sizeBytes: params.sizeBytes });
  } catch {
    // status already set to FAILED by ingestSource with a human-readable error
  }

  const fresh = await db.knowledgeSource.findUnique({ where: { id: source.id }, include: { _count: { select: { chunks: true } } } });
  return toKnowledgeDTO(fresh!);
}
