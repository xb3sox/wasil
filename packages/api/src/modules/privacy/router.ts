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
import { normalizePhone } from "../chat/directives";
import { eraseSubject, exportSubject, previewSubject } from "./subject";

import type { PrivacyActor, SubjectLookup } from "./subject";
import type { User } from "@workspace/auth";
import type { Context, Next } from "hono";

const id = z.string().trim().min(1).max(128);

// The identifier travels in a POST body only: request URLs are logged.
const lookupSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("email"), value: z.email().max(254) }),
  z.object({
    type: z.literal("phone"),
    value: z
      .string()
      .trim()
      .max(32)
      .refine((value) => normalizePhone(value) !== null),
  }),
  z.object({ type: z.literal("contactId"), value: id }),
  z.object({ type: z.literal("conversationId"), value: id }),
]);

const lookupBodySchema = z.object({ lookup: lookupSchema });

const eraseBodySchema = z.object({
  lookup: lookupSchema,
  /** Must repeat the identifier exactly: an explicit, subject-bound "yes". */
  confirmation: z.string().max(254),
});

/** Owners and admins only: these routes read or destroy a person's data. */
const adminOf = <P extends string>(
  c: Context<{ Variables: { user: User } }, P>,
  next: Next,
) =>
  enforceMembership({
    organizationId: c.req.param("id") ?? "",
    role: MemberRole.ADMIN,
  })(c, next);

function actorOf(c: Context<{ Variables: { user: User } }>): PrivacyActor {
  return {
    workspaceId: c.req.param("id") ?? "",
    userId: c.var.user.id,
    ...extractRequestAuditMeta(c),
  };
}

export const privacyRouter = new Hono<{ Variables: { user: User } }>()
  .use(enforceAuth, enforceVerifiedUser)
  .post(
    "/subject/preview",
    adminOf,
    validate("json", lookupBodySchema),
    async (c) =>
      c.json(
        await previewSubject(
          c.req.param("id") ?? "",
          c.req.valid("json").lookup as SubjectLookup,
        ),
      ),
  )
  .post(
    "/subject/export",
    adminOf,
    validate("json", lookupBodySchema),
    async (c) => {
      const result = await exportSubject(
        actorOf(c),
        c.req.valid("json").lookup as SubjectLookup,
      );
      if (!result) {
        throw new HttpException(HttpStatusCode.NOT_FOUND, {
          code: "privacy.subject_not_found",
          message: "No data found for this person",
        });
      }
      c.header(
        "content-disposition",
        `attachment; filename="subject-export-${result.receiptId}.json"`,
      );
      c.header("cache-control", "no-store");
      return c.json(result);
    },
  )
  .post(
    "/subject/erase",
    adminOf,
    validate("json", eraseBodySchema),
    async (c) => {
      const { lookup, confirmation } = c.req.valid("json");
      if (confirmation.trim() !== lookup.value.trim()) {
        throw new HttpException(HttpStatusCode.BAD_REQUEST, {
          code: "privacy.confirmation_mismatch",
          message: "Type the identifier again to confirm",
        });
      }
      return c.json(await eraseSubject(actorOf(c), lookup as SubjectLookup));
    },
  );
