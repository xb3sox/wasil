import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getEntitlements } from "@/lib/server/usage";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { genPublicId } from "@/lib/server/agent-utils";
import { toAgentDTO } from "@/lib/server/serialize";
import { API_ERROR_CODES } from "@/lib/types";

const createSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).nullable().optional(),
  purpose: z.enum(["SUPPORT", "SALES", "APPOINTMENTS", "GENERAL"]).default("SUPPORT"),
  defaultLanguage: z.enum(["ar", "en"]).default("ar"),
  tone: z.enum(["PROFESSIONAL", "FRIENDLY", "CONCISE", "SAUDI"]).default("PROFESSIONAL"),
  responseLength: z.enum(["CONCISE", "BALANCED", "DETAILED"]).default("BALANCED"),
  greeting: z.string().max(500).nullable().optional(),
  instructions: z.string().max(8000).nullable().optional(),
  widgetConfig: z.record(z.string(), z.unknown()).optional(),
  actions: z.record(z.string(), z.unknown()).optional(),
});

export async function GET() {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const agents = await db.agent.findMany({
      where: { orgId: ctx.orgId },
      orderBy: { updatedAt: "desc" },
    });
    return jsonOk(agents.map(toAgentDTO));
  } catch (e) {
    return handleApiError(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const data = await parseBody(req, createSchema);
    const e = await getEntitlements(ctx.orgId);
    if (e.usedAgents >= e.agents) {
      throw new HttpError(API_ERROR_CODES.QUOTA, `خطتك تسمح بـ ${e.agents} وكلاء — قم بالترقية أو أرشف وكيلاً`, 429);
    }
    const agent = await db.agent.create({
      data: {
        orgId: ctx.orgId,
        publicId: genPublicId(),
        name: data.name,
        description: data.description,
        purpose: data.purpose,
        defaultLanguage: data.defaultLanguage,
        tone: data.tone,
        responseLength: data.responseLength,
        greeting: data.greeting,
        instructions: data.instructions,
        widgetConfig: JSON.stringify(data.widgetConfig ?? { position: "end", color: "#0f766e" }),
        actions: JSON.stringify(data.actions ?? { escalateOnUnknown: true }),
        createdBy: ctx.userId,
      },
    });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.AGENT_CREATE, resourceRef: agent.id, metadata: { name: agent.name } });
    return jsonOk(toAgentDTO(agent), { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
