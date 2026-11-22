import { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getOrgAgent } from "@/lib/server/agent-utils";
import { toAgentDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { invalidateRagCache } from "@/lib/server/rag";
import { planOf } from "@/lib/plans";
import { API_ERROR_CODES } from "@/lib/types";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id } = await params;
    const agent = await getOrgAgent(ctx.orgId, id);
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);

    // Whole copy (agent + sources + chunks) runs in ONE interactive
    // transaction: a mid-copy failure previously left an orphan half-seeded
    // draft (and blocked re-duplication), and the agent/source quota checks
    // ran outside any transaction — N concurrent duplicates could all read
    // the same counts and overshoot the plan caps (check-then-act window).
    // SQLite serializes writes, so the transaction closes both gaps.
    const copy = await db.$transaction(async (tx) => {
      // Same agent-quota entitlements as POST /api/agents — duplication creates a new agent.
      const org = await tx.organization.findUnique({ where: { id: ctx.orgId }, select: { plan: true } });
      const plan = planOf(org?.plan ?? "TRIAL");
      const usedAgents = await tx.agent.count({ where: { orgId: ctx.orgId, status: { not: "ARCHIVED" } } });
      if (usedAgents >= plan.agents) {
        throw new HttpError(API_ERROR_CODES.QUOTA, `خطتك تسمح بـ ${plan.agents} وكلاء — قم بالترقية أو أرشف وكيلاً`, 429);
      }
      const sources = await tx.knowledgeSource.findMany({
        where: { agentId: id, status: "READY" },
        include: { chunks: true },
      });
      // Knowledge-source quota applies to copies too — otherwise duplicating an
      // agent with N sources repeatedly inflates the org past the plan cap.
      const usedSources = await tx.knowledgeSource.count({ where: { orgId: ctx.orgId, status: { not: "FAILED" } } });
      if (usedSources + sources.length > plan.knowledgeSources) {
        throw new HttpError(
          API_ERROR_CODES.QUOTA,
          `نسخ مصادر المعرفة ستتجاوز حد خطتك (${plan.knowledgeSources} مصدر) — قم بالترقية أو احذف مصادر أولًا`,
          429,
        );
      }
      const created = await tx.agent.create({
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
          // ISSUE-127 C2: hours gate is product config — a duplicate that
          // silently runs 24/7 would betray the owner's away-responder.
          businessHours: agent.businessHours,
          // The per-agent monthly cap is an entitlement safeguard — an
          // unconstrained duplicate would silently bill past the owner's limit.
          usageLimitMessages: agent.usageLimitMessages,
          createdBy: ctx.userId,
        },
      });
      // duplicate READY knowledge sources
      for (const s of sources) {
        const ns = await tx.knowledgeSource.create({
          data: { orgId: ctx.orgId, agentId: created.id, type: s.type, title: s.title, location: s.location, status: "PENDING" },
        });
        await tx.knowledgeChunk.createMany({
          data: s.chunks.map((c) => ({
            sourceId: ns.id, orgId: ctx.orgId, agentId: created.id,
            idx: c.idx, content: c.content, embedding: c.embedding, terms: c.terms, hash: c.hash,
          })),
        });
        await tx.knowledgeSource.update({ where: { id: ns.id }, data: { status: "READY", charCount: s.charCount, language: s.language, lastProcessedAt: new Date() } });
      }
      return created;
    }).catch((err) => {
      // Concurrent seeds/duplicates can collide on the deterministic-ish
      // publicId — surface as a clean conflict instead of a raw 500.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new HttpError(API_ERROR_CODES.CONFLICT, "تعارض أثناء نسخ الوكيل — أعد المحاولة", 409);
      }
      throw err;
    });

    invalidateRagCache(ctx.orgId); // PERF-1: duplication copied READY chunks into new sources
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.AGENT_DUPLICATE, resourceRef: copy.id });
    return jsonOk(toAgentDTO(copy), { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
