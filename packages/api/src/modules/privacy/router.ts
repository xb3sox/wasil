/**
 * Workspace privacy controls (issue #76): the data export (owners only)
 * and the conversation retention window (owners change it).
 */
import { Hono } from "hono";

import { MemberRole } from "@workspace/auth";

import {
  enforceAuth,
  enforceMembership,
  enforceVerifiedUser,
  validate,
} from "../../middleware";
import {
  checkAndConsumeRateLimits,
  throwRateLimitExceeded,
} from "../abuse/rate-limiter";
import { extractRequestAuditMeta, recordAuditEvent } from "../audit/service";
import { buildWorkspaceExport } from "./export";
import {
  getConversationRetentionDays,
  updateConversationRetentionDays,
  updateRetentionSchema,
} from "./retention";

/** Exports per workspace per hour (docs/data-map.md §3). */
const EXPORT_LIMIT_PER_HOUR = 5;
const HOUR_MS = 60 * 60 * 1000;

function exportFilename(workspaceId: string, exportedAt: string): string {
  const id = workspaceId.replace(/[^A-Za-z0-9_-]/g, "_");
  return `wasil-export-${id}-${exportedAt.slice(0, 10)}.json`;
}

export const privacyRouter = new Hono()
  .use(enforceAuth)
  .get(
    "/retention",
    (c, next) =>
      enforceMembership({ organizationId: c.req.param("id") ?? "" })(c, next),
    async (c) =>
      c.json({
        retentionDays: await getConversationRetentionDays(
          c.req.param("id") ?? "",
        ),
      }),
  )
  .put(
    "/retention",
    enforceVerifiedUser,
    // A shorter window deletes data: owners only, like deleting the workspace.
    (c, next) =>
      enforceMembership({
        organizationId: c.req.param("id") ?? "",
        role: MemberRole.OWNER,
      })(c, next),
    validate("json", updateRetentionSchema),
    async (c) =>
      c.json({
        retentionDays: await updateConversationRetentionDays({
          workspaceId: c.req.param("id") ?? "",
          actorId: c.var.user.id,
          retentionDays: c.req.valid("json").retentionDays,
          ...extractRequestAuditMeta(c),
        }),
      }),
  )
  .post(
    "/export",
    enforceVerifiedUser,
    // One file holds every contact, message, lead and member email: owners only.
    (c, next) =>
      enforceMembership({
        organizationId: c.req.param("id") ?? "",
        role: MemberRole.OWNER,
      })(c, next),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const outcome = await checkAndConsumeRateLimits([
        {
          scope: "workspace",
          key: `privacy-export:${workspaceId}`,
          limit: EXPORT_LIMIT_PER_HOUR,
          windowMs: HOUR_MS,
        },
      ]);
      if (!outcome.allowed && outcome.exceeded) {
        throwRateLimitExceeded(outcome.exceeded);
      }

      const result = await buildWorkspaceExport(workspaceId);
      // No file leaves without its audit event: a failed write fails the call.
      await recordAuditEvent({
        workspaceId,
        actorType: "user",
        actorId: c.var.user.id,
        action: "workspace.data_exported",
        resourceType: "organization",
        resourceId: workspaceId,
        ...extractRequestAuditMeta(c),
        diff: { counts: result.counts, truncated: result.truncated },
      });

      return c.body(JSON.stringify(result.file), 200, {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="${exportFilename(workspaceId, result.file.exportedAt)}"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      });
    },
  );
