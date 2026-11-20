import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError, parseBody } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { getOrgAgent, validateForPublish } from "@/lib/server/agent-utils";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { toAgentDTO } from "@/lib/server/serialize";
import { parseJson } from "@/lib/server/json";
import { diffAgentConfigs } from "@/lib/agent-diff";
import { API_ERROR_CODES } from "@/lib/types";
import type { AgentDTO } from "@/lib/types";

/**
 * POST /api/agents/[id]/rollback — restore a published snapshot (ISSUE-124).
 *
 * Laws (mirroring the publish route):
 * - Versions only move FORWARD: a rollback applies the old config but mints a
 *   NEW AgentVersion (N+1) holding the restored config. History is append-only
 *   — "undo the undo" is just another rollback, never a delete.
 * - Config-only restore: status is operational state (a paused agent stays
 *   paused until resumed); identity fields (id/orgId/publicId) are never
 *   touched. The minted snapshot embeds the agent's CURRENT status so the
 *   publish route's GATE-1 fingerprint check stays coherent.
 * - Idempotent: if the live config already matches the target snapshot
 *   (diffAgentConfigs === []), return the current row without minting — the
 *   same no-version-churn law as publish.
 * - Concurrency: same P2002 arbitration as publish — the unique
 *   (agentId, version) constraint arbitrates racing writers; the loser
 *   re-reads and retries.
 */
const ROLLBACK_MAX_ATTEMPTS = 3;

const rollbackSchema = z.object({
  version: z.number().int().positive(),
});

/** Prisma update payload from a parsed snapshot — blobs re-serialized. */
function restoreData(s: AgentDTO) {
  return {
    name: s.name,
    description: s.description ?? null,
    purpose: s.purpose,
    defaultLanguage: s.defaultLanguage,
    tone: s.tone,
    responseLength: s.responseLength,
    greeting: s.greeting ?? null,
    instructions: s.instructions ?? null,
    escalationRules: s.escalationRules ?? null,
    model: s.model,
    temperature: s.temperature,
    dataCapture: JSON.stringify(s.dataCapture ?? {}),
    actions: JSON.stringify(s.actions ?? {}),
    widgetConfig: JSON.stringify(s.widgetConfig ?? {}),
    allowedOrigins: JSON.stringify(s.allowedOrigins ?? []),
    usageLimitMessages: s.usageLimitMessages ?? null,
  };
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth("AGENT_MANAGER");
    const { id } = await params;
    const body = await parseBody(req, rollbackSchema);

    let updated: Awaited<ReturnType<typeof db.agent.update>> | null = null;
    let fromVersion = 0;
    let restoredTo = 0;
    for (let attempt = 0; attempt < ROLLBACK_MAX_ATTEMPTS && !updated; attempt++) {
      // Re-read on every retry — the version baseline must match the row the
      // insert will claim (same protocol as publish).
      const agent = await getOrgAgent(ctx.orgId, id);
      if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الوكيل غير موجود", 404);
      const row = await db.agentVersion.findUnique({
        where: { agentId_version: { agentId: id, version: body.version } },
      });
      if (!row) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "الإصدار غير موجود", 404);
      const snapshot = parseJson<AgentDTO | null>(row.snapshot, null);
      if (!snapshot) throw new HttpError(API_ERROR_CODES.INTERNAL, "لقطة الإصدار تالفة", 500);

      // Idempotent restore: live config already matches the target — nothing
      // to apply, no version churn (publish GATE-1 symmetry).
      if (diffAgentConfigs(toAgentDTO(agent), snapshot).length === 0) {
        return jsonOk(toAgentDTO(agent));
      }

      // Belt-and-braces: snapshots were publishable when minted, but stored
      // JSON is still validated before it can flow back into a live agent.
      const errors = validateForPublish({
        name: snapshot.name,
        purpose: snapshot.purpose,
        defaultLanguage: snapshot.defaultLanguage,
        tone: snapshot.tone,
        responseLength: snapshot.responseLength,
        temperature: snapshot.temperature,
        actions: snapshot.actions,
        widgetConfig: snapshot.widgetConfig,
        allowedOrigins: snapshot.allowedOrigins,
      });
      if (errors.length > 0) {
        throw new HttpError(API_ERROR_CODES.INTERNAL, `لقطة غير صالحة: ${errors.join("، ")}`, 500);
      }

      try {
        const [agentRow] = await db.$transaction([
          db.agent.update({ where: { id }, data: { ...restoreData(snapshot), version: { increment: 1 } } }),
          db.agentVersion.create({
            data: {
              agentId: id,
              version: agent.version + 1,
              // The restored-config snapshot records the state being served:
              // current operational status + the version number claimed.
              snapshot: JSON.stringify({ ...snapshot, status: agent.status, version: agent.version + 1 }),
            },
          }),
        ]);
        updated = agentRow;
        fromVersion = agent.version;
        restoredTo = body.version;
      } catch (err) {
        // Unique collision on (agentId, version) → a concurrent publish or
        // rollback claimed N+1 between our read and insert; retry fresh.
        const isVersionRace =
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002" &&
          attempt < ROLLBACK_MAX_ATTEMPTS - 1;
        if (!isVersionRace) throw err;
      }
    }
    if (!updated) {
      throw new HttpError(API_ERROR_CODES.CONFLICT, "تعارض في استعادة الوكيل — أعد المحاولة", 409);
    }

    await audit({
      orgId: ctx.orgId,
      actorRef: ctx.userName,
      action: AUDIT_ACTIONS.AGENT_ROLLBACK,
      resourceRef: id,
      metadata: { fromVersion, restoredTo, newVersion: fromVersion + 1 },
    });
    return jsonOk(toAgentDTO(updated));
  } catch (e) {
    return handleApiError(e);
  }
}
