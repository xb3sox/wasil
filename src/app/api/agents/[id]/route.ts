import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk, HttpError } from "@/lib/server/http";
import { parseJson } from "@/lib/server/json";
import { requireAuth } from "@/lib/server/guard";
import { getOrgAgent, agentActionsSchema, agentWidgetConfigSchema } from "@/lib/server/agent-utils";
import { businessHoursSchema } from "@/lib/server/business-hours";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { toAgentDTO } from "@/lib/server/serialize";
import { API_ERROR_CODES } from "@/lib/types";

const updateSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(2000).nullable().optional(),
  purpose: z.enum(["SUPPORT", "SALES", "APPOINTMENTS", "GENERAL"]).optional(),
  defaultLanguage: z.enum(["ar", "en"]).optional(),
  tone: z.enum(["PROFESSIONAL", "FRIENDLY", "CONCISE", "SAUDI"]).optional(),
  responseLength: z.enum(["CONCISE", "BALANCED", "DETAILED"]).optional(),
  greeting: z.string().max(500).nullable().optional(),
  instructions: z.string().max(8000).nullable().optional(),
  escalationRules: z.string().max(4000).nullable().optional(),
  temperature: z.number().min(0).max(1).optional(),
  widgetConfig: agentWidgetConfigSchema,
  actions: agentActionsSchema,
  allowedOrigins: z.array(z.string().max(200)).max(20).optional(),
  usageLimitMessages: z.number().int().min(1).max(100000).nullable().optional(),
  // ISSUE-127 C2 — strict shape: HH:MM bounds, max 3 windows/day ("0"=Sunday
  // per the Saudi week), awayMessage ≤ 300 chars. Stored as JSON; "{}" default
  // (pre-config agents) parses to always-on on the read side. OPTIONAL —
  // PATCH is partial-update (every sibling field is optional); the settings
  // tab sends it, the widget/channels tab does not (orchestrator fix after
  // the C2/C3 parallel waves collided on a required field).
  businessHours: businessHoursSchema.optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id } = await params;
    const agent = await getOrgAgent(ctx.orgId, id);
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);
    return jsonOk(toAgentDTO(agent));
  } catch (e) {
    return handleApiError(e);
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id } = await params;
    const existing = await getOrgAgent(ctx.orgId, id);
    if (!existing) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);
    const data = await parseBody(req, updateSchema);

    const agent = await db.agent.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.purpose !== undefined ? { purpose: data.purpose } : {}),
        ...(data.defaultLanguage !== undefined ? { defaultLanguage: data.defaultLanguage } : {}),
        ...(data.tone !== undefined ? { tone: data.tone } : {}),
        ...(data.responseLength !== undefined ? { responseLength: data.responseLength } : {}),
        ...(data.greeting !== undefined ? { greeting: data.greeting } : {}),
        ...(data.instructions !== undefined ? { instructions: data.instructions } : {}),
        ...(data.escalationRules !== undefined ? { escalationRules: data.escalationRules } : {}),
        ...(data.temperature !== undefined ? { temperature: data.temperature } : {}),
        ...(data.widgetConfig !== undefined
          ? { widgetConfig: JSON.stringify({ ...parseJson<Record<string, unknown>>(existing.widgetConfig, {}), ...data.widgetConfig }) }
          : {}),
        ...(data.actions !== undefined
          ? { actions: JSON.stringify({ ...parseJson<Record<string, unknown>>(existing.actions, {}), ...data.actions }) }
          : {}),
        ...(data.allowedOrigins !== undefined ? { allowedOrigins: JSON.stringify(data.allowedOrigins) } : {}),
        ...(data.usageLimitMessages !== undefined ? { usageLimitMessages: data.usageLimitMessages } : {}),
        ...(data.businessHours !== undefined ? { businessHours: JSON.stringify(data.businessHours) } : {}),
      },
    });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.AGENT_UPDATE, resourceRef: id, metadata: { fields: Object.keys(data) } });
    return jsonOk(toAgentDTO(agent));
  } catch (e) {
    return handleApiError(e);
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("ADMIN");
    const { id } = await params;
    const existing = await getOrgAgent(ctx.orgId, id);
    if (!existing) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);
    await db.agent.delete({ where: { id } });
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.AGENT_DELETE, resourceRef: id, metadata: { name: existing.name } });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
