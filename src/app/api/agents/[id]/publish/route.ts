import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getOrgAgent, validateForPublish } from "@/lib/server/agent-utils";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { toAgentDTO } from "@/lib/server/serialize";
import { API_ERROR_CODES } from "@/lib/types";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id } = await params;
    const agent = await getOrgAgent(ctx.orgId, id);
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);
    if (agent.status === "ACTIVE") return jsonOk(toAgentDTO(agent));

    const dto = toAgentDTO(agent);
    const errors = validateForPublish({
      name: dto.name,
      purpose: dto.purpose,
      defaultLanguage: dto.defaultLanguage,
      tone: dto.tone,
      responseLength: dto.responseLength,
      temperature: dto.temperature,
      actions: dto.actions,
      widgetConfig: dto.widgetConfig,
      allowedOrigins: dto.allowedOrigins,
    });
    if (errors.length > 0) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, `لا يمكن النشر: ${errors.join("، ")}`, 400, errors);
    }

    const [updated] = await db.$transaction([
      db.agent.update({ where: { id }, data: { status: "ACTIVE", version: { increment: 1 } } }),
      db.agentVersion.create({
        data: {
          agentId: id,
          version: agent.version + 1,
          snapshot: JSON.stringify(dto),
        },
      }),
    ]);
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.AGENT_PUBLISH, resourceRef: id, metadata: { version: agent.version + 1 } });
    return jsonOk(toAgentDTO(updated));
  } catch (e) {
    return handleApiError(e);
  }
}
