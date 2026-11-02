import { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getOrgAgent } from "@/lib/server/agent-utils";
import { getEntitlements } from "@/lib/server/usage";
import { toAgentDTO } from "@/lib/server/serialize";
import { API_ERROR_CODES } from "@/lib/types";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id } = await params;
    const agent = await getOrgAgent(ctx.orgId, id);
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);
    // Same agent-quota entitlements as POST /api/agents — duplication creates a new agent.
    const e = await getEntitlements(ctx.orgId);
    if (e.usedAgents >= e.agents) {
      throw new HttpError(API_ERROR_CODES.QUOTA, `خطتك تسمح بـ ${e.agents} وكلاء — قم بالترقية أو أرشف وكيلاً`, 429);
    }
    const sources = await db.knowledgeSource.findMany({
      where: { agentId: id, status: "READY" },
      include: { chunks: true },
    });
    // Knowledge-source quota applies to copies too — otherwise duplicating an
    // agent with N sources repeatedly inflates the org past the plan cap.
    if (e.usedSources + sources.length > e.knowledgeSources) {
      throw new HttpError(
        API_ERROR_CODES.QUOTA,
        `نسخ مصادر المعرفة ستتجاوز حد خطتك (${e.knowledgeSources} مصدر) — قم بالترقية أو احذف مصادر أولًا`,
        429,
      );
    }
    const copy = await db.agent.create({
      data: {
        orgId: ctx.orgId,
        publicId: `dup-${agent.publicId.slice(0, 8)}-${randomBytes(6).toString("hex")}`,
        name: `${agent.name} (نسخة)`,
        description: agent.description,
        purpose: agent.purpose,
        status: "DRAFT",
        defaultLanguage: agent.defaultLanguage,
        tone: agent.tone,
        responseLength: agent.responseLength,
        greeting: agent.greeting,
        instructions: agent.instructions,
        escalationRules: agent.escalationRules,
        temperature: agent.temperature,
        dataCapture: agent.dataCapture,
        actions: agent.actions,
        widgetConfig: agent.widgetConfig,
        allowedOrigins: agent.allowedOrigins,
        // The per-agent monthly cap is an entitlement safeguard — an
        // unconstrained duplicate would silently bill past the owner's limit.
        usageLimitMessages: agent.usageLimitMessages,
        createdBy: ctx.userId,
      },
    });
    // duplicate READY knowledge sources
    for (const s of sources) {
      const ns = await db.knowledgeSource.create({
        data: { orgId: ctx.orgId, agentId: copy.id, type: s.type, title: s.title, location: s.location, status: "PENDING" },
      });
      await db.knowledgeChunk.createMany({
        data: s.chunks.map((c) => ({
          sourceId: ns.id, orgId: ctx.orgId, agentId: copy.id,
          idx: c.idx, content: c.content, embedding: c.embedding, terms: c.terms, hash: c.hash,
        })),
      });
      await db.knowledgeSource.update({ where: { id: ns.id }, data: { status: "READY", charCount: s.charCount, language: s.language, lastProcessedAt: new Date() } });
    }
    await import("@/lib/server/audit").then((m) => m.audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: m.AUDIT_ACTIONS.AGENT_DUPLICATE, resourceRef: copy.id }));
    return jsonOk(toAgentDTO(copy), { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
