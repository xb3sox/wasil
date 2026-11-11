import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getOrgAgent, validateForPublish } from "@/lib/server/agent-utils";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { toAgentDTO } from "@/lib/server/serialize";
import { API_ERROR_CODES } from "@/lib/types";

// Two users clicking publish together both read version N and try to insert
// N+1 — the AgentVersion @@unique([agentId,version]) constraint now arbitrates:
// the loser retries the read-increment-insert against the winner's new version.
const PUBLISH_MAX_ATTEMPTS = 3;

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id } = await params;

    let updated: Awaited<ReturnType<typeof db.agent.update>> | null = null;
    let publishedVersion = 0;
    for (let attempt = 0; attempt < PUBLISH_MAX_ATTEMPTS && !updated; attempt++) {
      // Re-read on every retry — the version baseline must match the row the
      // insert will claim.
      const agent = await getOrgAgent(ctx.orgId, id);
      if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);
      // Audit r2 (FN-5): an ACTIVE agent can re-publish — edits apply live via
      // PATCH, so "publish update" snapshots a new version when the config
      // drifted from the last snapshot. Identical content is idempotent,
      // which also preserves the concurrent-publisher arbitration (the
      // racing winner already snapshotted this exact config).
      if (agent.status === "ACTIVE") {
        const lastSnapshot = await db.agentVersion.findFirst({
          where: { agentId: id },
          orderBy: { version: "desc" },
          select: { snapshot: true },
        });
        if (lastSnapshot?.snapshot === JSON.stringify(toAgentDTO(agent))) {
          return jsonOk(toAgentDTO(agent));
        }
      }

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

      try {
        const [row] = await db.$transaction([
          db.agent.update({ where: { id }, data: { status: "ACTIVE", version: { increment: 1 } } }),
          db.agentVersion.create({
            data: {
              agentId: id,
              version: agent.version + 1,
              snapshot: JSON.stringify(dto),
            },
          }),
        ]);
        updated = row;
        publishedVersion = agent.version + 1;
      } catch (err) {
        // Unique collision on (agentId, version) → another publisher claimed
        // version N+1 between our read and insert; retry with a fresh read.
        const isVersionRace =
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002" &&
          attempt < PUBLISH_MAX_ATTEMPTS - 1;
        if (!isVersionRace) throw err;
      }
    }
    if (!updated) {
      throw new HttpError(API_ERROR_CODES.CONFLICT, "تعارض في نشر الوكيل — أعد المحاولة", 409);
    }

    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.AGENT_PUBLISH, resourceRef: id, metadata: { version: publishedVersion } });
    return jsonOk(toAgentDTO(updated));
  } catch (e) {
    return handleApiError(e);
  }
}
