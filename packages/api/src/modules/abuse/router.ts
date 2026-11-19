import { Hono } from "hono";
import * as z from "zod";

import {
  enforceAuth,
  enforceOrganizationPermission,
  validate,
} from "../../middleware";
import { extractRequestAuditMeta } from "../audit/service";
import {
  getWorkspaceAbuseControls,
  updateWorkspaceAbuseControls,
} from "./service";

const updateAbuseControlsSchema = z.object({
  monthlySpendCapUsd: z.number().min(0).max(1_000_000).nullable().optional(),
  ipRequestsPerMinute: z
    .number()
    .int()
    .min(1)
    .max(10_000)
    .nullable()
    .optional(),
  sessionRequestsPerMinute: z
    .number()
    .int()
    .min(1)
    .max(1_000)
    .nullable()
    .optional(),
  workspaceRequestsPerMinute: z
    .number()
    .int()
    .min(1)
    .max(100_000)
    .nullable()
    .optional(),
});

export const abuseControlsRouter = new Hono()
  .use(enforceAuth)
  .get(
    "/",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { audit: ["read"] },
      })(c, next),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      return c.json(await getWorkspaceAbuseControls(workspaceId));
    },
  )
  .patch(
    "/",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { billing: ["update"] },
      })(c, next),
    validate("json", updateAbuseControlsSchema),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const userId = c.var.user.id;
      const body = c.req.valid("json");
      const meta = extractRequestAuditMeta(c);

      const updated = await updateWorkspaceAbuseControls({
        workspaceId,
        actorId: userId,
        patch: body,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return c.json(updated);
    },
  );
