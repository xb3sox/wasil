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

/**
 * The records the owner picked from an email / phone lookup's candidates
 * (a lookup by id needs none).
 */
const selectSchema = z
  .object({
    contactIds: z.array(id).max(1_000).default([]),
    conversationIds: z.array(id).max(10_000).default([]),
    leadIds: z.array(id).max(10_000).default([]),
  })
  .optional();

const lookupBodySchema = z.object({
  lookup: lookupSchema,
  select: selectSchema,
});

const exportBodySchema = z.object({
  lookup: lookupSchema,
  select: selectSchema,
  /** The previous page's `next` (an opaque signed token). */
  continueFrom: z.string().min(1).max(8_192).optional(),
});

const eraseBodySchema = z.object({
  lookup: lookupSchema,
  select: selectSchema,
  /** Must repeat the identifier exactly: an explicit, subject-bound "yes". */
  confirmation: z.string().max(254),
  /**
   * The preview's `confirmToken`: binds the erase to this user, this
   * identifier and exactly the records picked; expires. A mismatch is
   * refused before anything is deleted.
   */
  confirmToken: z.string().min(1).max(1_024),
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
  };
}

export const privacyRouter = new Hono<{ Variables: { user: User } }>()
  .use(enforceAuth, enforceVerifiedUser)
  .post(
    "/subject/preview",
    adminOf,
    validate("json", lookupBodySchema),
    async (c) => {
      const { lookup, select } = c.req.valid("json");
      return c.json(
        await previewSubject(actorOf(c), lookup as SubjectLookup, select),
      );
    },
  )
  .post(
    "/subject/export",
    adminOf,
    validate("json", exportBodySchema),
    async (c) => {
      const { lookup, select, continueFrom } = c.req.valid("json");
      const result = await exportSubject(actorOf(c), lookup as SubjectLookup, {
        select,
        continueFrom,
      });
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
      const { lookup, select, confirmation, confirmToken } =
        c.req.valid("json");
      if (confirmation.trim() !== lookup.value.trim()) {
        throw new HttpException(HttpStatusCode.BAD_REQUEST, {
          code: "privacy.confirmation_mismatch",
          message: "Type the identifier again to confirm",
        });
      }
      return c.json(
        await eraseSubject(actorOf(c), lookup as SubjectLookup, {
          confirmToken,
          select,
        }),
      );
    },
  );
