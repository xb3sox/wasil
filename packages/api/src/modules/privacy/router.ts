import { Hono } from "hono";
import * as z from "zod";

import { MemberRole } from "@workspace/auth";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import {
  enforceAuth,
  enforceMembership,
  enforceVerifiedUser,
  validate,
} from "../../middleware";
import { extractRequestAuditMeta } from "../audit/service";
import { eraseContact } from "./service";

import type { User } from "@workspace/auth";

/** The contact id, repeated in the body as confirmation. */
const eraseContactSchema = z.object({
  confirm: z.string().trim().min(1).max(128),
});

/**
 * Privacy requests for one workspace (issue #76), under
 * `/api/organizations/:id/privacy`. Owners and admins only. Workspace erase
 * runs through Better Auth's `/organization/delete` (owners only).
 */
export const privacyRouter = new Hono<{ Variables: { user: User } }>()
  .use(enforceAuth)
  .post(
    "/contacts/:contactId/erase",
    enforceVerifiedUser,
    (c, next) =>
      enforceMembership({
        organizationId: c.req.param("id") ?? "",
        role: MemberRole.ADMIN,
      })(c, next),
    validate("json", eraseContactSchema),
    async (c) => {
      const contactId = c.req.param("contactId");
      if (c.req.valid("json").confirm !== contactId) {
        throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
          code: "privacy.confirmation_mismatch",
          message: "Repeat the contact id to confirm the erase",
        });
      }

      return c.json(
        await eraseContact({
          workspaceId: c.req.param("id") ?? "",
          contactId,
          actor: { userId: c.var.user.id, ...extractRequestAuditMeta(c) },
        }),
      );
    },
  );
