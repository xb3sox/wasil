import { Hono } from "hono";
import * as z from "zod";

import { MemberRole } from "@workspace/auth";
import {
  conversationChannelEnum,
  conversationHandlingModeEnum,
  conversationPriorityEnum,
  conversationStatusEnum,
} from "@workspace/db/schema";

import {
  enforceAuth,
  enforceMembership,
  enforceVerifiedUserOnWrites,
  validate,
} from "../../middleware";
import { extractRequestAuditMeta } from "../audit/service";
import { templateParameterSchema } from "../whatsapp/templates";
import {
  addConversationLabel,
  addInternalNote,
  applyHandoffAction,
  assignConversation,
  createCannedResponse,
  createLabel,
  deleteCannedResponse,
  deleteLabel,
  exportConversation,
  getConversation,
  getInboxTeams,
  getQueueCounts,
  listConversationMessages,
  listCannedResponses,
  listConversations,
  listLabels,
  listNotifications,
  markConversationRead,
  markNotificationsRead,
  removeConversationLabel,
  retryMessageSend,
  sendStaffReply,
  sendTemplateMessage,
  setAgentDefaultTeam,
  setConversationTeam,
  setInboxAvailability,
  setMemberCapacity,
  updateCannedResponse,
  updateConversationFlags,
  updateLabel,
} from "./service";
import {
  createChildTicket,
  createCustomStatus,
  deleteCustomStatus,
  listCustomStatuses,
  listMergeCandidates,
  mergeConversations,
  setConversationCustomStatus,
  updateCustomStatus,
} from "./tickets";

import type { InboxActor } from "./service";
import type { User } from "@workspace/auth";
import type { Context, Next } from "hono";

const id = z.string().trim().min(1).max(128);

const listConversationsQuerySchema = z.object({
  status: z.enum([...conversationStatusEnum.enumValues, "open"]).optional(),
  handlingMode: z.enum(conversationHandlingModeEnum.enumValues).optional(),
  assignee: z.union([z.enum(["me", "unassigned"]), id]).optional(),
  labelId: id.optional(),
  teamId: id.optional(),
  customStatusId: id.optional(),
  channel: z.enum(conversationChannelEnum.enumValues).optional(),
  agentId: id.optional(),
  unread: z.stringbool().optional(),
  q: z.string().trim().min(1).max(120).optional(),
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const listMessagesQuerySchema = z.object({
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const readBodySchema = z.object({ throughMessageId: id });

const messageBodySchema = z.object({
  content: z.string().trim().min(1).max(4000),
});

const retryBodySchema = z.object({
  acceptDuplicateRisk: z.boolean().optional(),
});

const templateMessageSchema = z.object({
  templateId: id,
  parameters: z.array(templateParameterSchema).max(50).default([]),
});

const assignBodySchema = z.object({ userId: id.nullable() });

const teamBodySchema = z.object({ teamId: id.nullable() });

const availabilityBodySchema = z.object({ online: z.boolean() });

/** Null: no cap. Zero keeps auto-assignment from picking the member. */
const capacityBodySchema = z.object({
  maxOpenConversations: z.number().int().min(0).max(500).nullable(),
});

const flagsBodySchema = z
  .object({
    pinned: z.boolean().optional(),
    priority: z.enum(conversationPriorityEnum.enumValues).optional(),
  })
  .refine((v) => v.pinned !== undefined || v.priority !== undefined, {
    message: "Nothing to update",
  });

const labelColor = z
  .string()
  .regex(/^(primary|destructive|warning|success|chart-[1-5])$/);

const createLabelSchema = z.object({
  name: z.string().trim().min(1).max(50),
  color: labelColor.optional(),
});

const updateLabelSchema = createLabelSchema
  .partial()
  .refine((v) => v.name !== undefined || v.color !== undefined, {
    message: "Nothing to update",
  });

const createCannedSchema = z.object({
  title: z.string().trim().min(1).max(100),
  body: z.string().trim().min(1).max(4000),
});

const updateCannedSchema = createCannedSchema
  .partial()
  .refine((v) => v.title !== undefined || v.body !== undefined, {
    message: "Nothing to update",
  });

const createStatusSchema = z.object({
  name: z.string().trim().min(1).max(50),
  color: labelColor.optional(),
});

const updateStatusSchema = createStatusSchema
  .partial()
  .refine((v) => v.name !== undefined || v.color !== undefined, {
    message: "Nothing to update",
  });

const customStatusBodySchema = z.object({ customStatusId: id.nullable() });

const childTicketSchema = z.object({
  title: z.string().trim().min(1).max(200),
  note: z.string().trim().min(1).max(4000).optional(),
  assigneeId: id.nullable().optional(),
  teamId: id.nullable().optional(),
});

const mergeBodySchema = z.object({ sourceConversationId: id });

const exportQuerySchema = z.object({
  format: z.enum(["json", "csv"]).default("json"),
  /** Internal notes are staff-only and left out unless asked for. */
  notes: z.stringbool().default(false),
});

const listNotificationsQuerySchema = z.object({
  unread: z.stringbool().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/** Any workspace member works the inbox; admins manage workspace labels. */
const member =
  (role: MemberRole = MemberRole.MEMBER) =>
  <P extends string>(
    c: Context<{ Variables: { user: User } }, P>,
    next: Next,
  ) =>
    enforceMembership({ organizationId: c.req.param("id") ?? "", role })(
      c,
      next,
    );

function actorOf(c: Context<{ Variables: { user: User } }>): InboxActor {
  return {
    workspaceId: c.req.param("id") ?? "",
    userId: c.var.user.id,
    ...extractRequestAuditMeta(c),
  };
}

const conversationPath = "/conversations/:conversationId";

export const inboxRouter = new Hono<{ Variables: { user: User } }>()
  .use(enforceAuth, enforceVerifiedUserOnWrites)
  .get(
    "/conversations",
    member(),
    validate("query", listConversationsQuerySchema),
    async (c) => {
      const { unread, ...query } = c.req.valid("query");
      return c.json(
        await listConversations({
          ...query,
          unreadOnly: unread,
          workspaceId: c.req.param("id") ?? "",
          userId: c.var.user.id,
        }),
      );
    },
  )
  .get("/counts", member(), async (c) =>
    c.json({
      counts: await getQueueCounts(c.req.param("id") ?? "", c.var.user.id),
    }),
  )
  .get(
    `${conversationPath}/export`,
    member(),
    validate("query", exportQuerySchema),
    async (c) => {
      const { format, notes } = c.req.valid("query");
      const file = await exportConversation(
        actorOf(c),
        c.req.param("conversationId"),
        { format, includeNotes: notes },
      );
      return c.body(file.body, 200, {
        "content-type": file.contentType,
        "content-disposition": `attachment; filename="${file.filename}"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      });
    },
  )
  .get(conversationPath, member(), async (c) =>
    c.json({
      conversation: await getConversation(
        c.req.param("id") ?? "",
        c.req.param("conversationId"),
      ),
    }),
  )
  .get(
    `${conversationPath}/messages`,
    member(),
    validate("query", listMessagesQuerySchema),
    async (c) =>
      c.json(
        await listConversationMessages({
          workspaceId: c.req.param("id") ?? "",
          conversationId: c.req.param("conversationId"),
          ...c.req.valid("query"),
        }),
      ),
  )
  .post(
    `${conversationPath}/messages`,
    member(),
    validate("json", messageBodySchema),
    async (c) =>
      c.json(
        {
          message: await sendStaffReply(
            actorOf(c),
            c.req.param("conversationId"),
            c.req.valid("json").content,
          ),
        },
        201,
      ),
  )
  .post(
    `${conversationPath}/messages/:messageId/retry`,
    member(),
    validate("json", retryBodySchema),
    async (c) =>
      c.json({
        message: await retryMessageSend(
          actorOf(c),
          c.req.param("conversationId"),
          c.req.param("messageId"),
          c.req.valid("json"),
        ),
      }),
  )
  .post(
    `${conversationPath}/template-messages`,
    member(),
    validate("json", templateMessageSchema),
    async (c) =>
      c.json(
        {
          message: await sendTemplateMessage(
            actorOf(c),
            c.req.param("conversationId"),
            c.req.valid("json"),
          ),
        },
        201,
      ),
  )
  .post(
    `${conversationPath}/notes`,
    member(),
    validate("json", messageBodySchema),
    async (c) =>
      c.json(
        {
          message: await addInternalNote(
            actorOf(c),
            c.req.param("conversationId"),
            c.req.valid("json").content,
          ),
        },
        201,
      ),
  )
  .post(
    `${conversationPath}/read`,
    member(),
    validate("json", readBodySchema),
    async (c) => {
      await markConversationRead(
        actorOf(c),
        c.req.param("conversationId"),
        c.req.valid("json").throughMessageId,
      );
      return c.json({ success: true });
    },
  )
  .post(`${conversationPath}/takeover`, member(), async (c) =>
    c.json({
      conversation: await applyHandoffAction(
        actorOf(c),
        c.req.param("conversationId"),
        "takeover",
      ),
    }),
  )
  .post(`${conversationPath}/resume-ai`, member(), async (c) =>
    c.json({
      conversation: await applyHandoffAction(
        actorOf(c),
        c.req.param("conversationId"),
        "resume_ai",
      ),
    }),
  )
  .post(`${conversationPath}/resolve`, member(), async (c) =>
    c.json({
      conversation: await applyHandoffAction(
        actorOf(c),
        c.req.param("conversationId"),
        "close",
      ),
    }),
  )
  .post(`${conversationPath}/reopen`, member(), async (c) =>
    c.json({
      conversation: await applyHandoffAction(
        actorOf(c),
        c.req.param("conversationId"),
        "reopen",
      ),
    }),
  )
  .post(
    `${conversationPath}/assign`,
    member(),
    validate("json", assignBodySchema),
    async (c) =>
      c.json({
        conversation: await assignConversation(
          actorOf(c),
          c.req.param("conversationId"),
          c.req.valid("json").userId,
        ),
      }),
  )
  .post(
    `${conversationPath}/team`,
    member(),
    validate("json", teamBodySchema),
    async (c) =>
      c.json({
        conversation: await setConversationTeam(
          actorOf(c),
          c.req.param("conversationId"),
          c.req.valid("json").teamId,
        ),
      }),
  )
  .get("/teams", member(), async (c) =>
    c.json(await getInboxTeams(c.req.param("id") ?? "")),
  )
  .put(
    "/availability",
    member(),
    validate("json", availabilityBodySchema),
    async (c) =>
      c.json(
        await setInboxAvailability(actorOf(c), c.req.valid("json").online),
      ),
  )
  .patch(
    "/staff/:userId",
    member(MemberRole.ADMIN),
    validate("json", capacityBodySchema),
    async (c) =>
      c.json(
        await setMemberCapacity(
          actorOf(c),
          c.req.param("userId"),
          c.req.valid("json").maxOpenConversations,
        ),
      ),
  )
  .put(
    "/agents/:agentId/default-team",
    member(MemberRole.ADMIN),
    validate("json", teamBodySchema),
    async (c) =>
      c.json(
        await setAgentDefaultTeam(
          actorOf(c),
          c.req.param("agentId"),
          c.req.valid("json").teamId,
        ),
      ),
  )
  .patch(
    conversationPath,
    member(),
    validate("json", flagsBodySchema),
    async (c) =>
      c.json({
        conversation: await updateConversationFlags(
          actorOf(c),
          c.req.param("conversationId"),
          c.req.valid("json"),
        ),
      }),
  )
  .put(
    `${conversationPath}/custom-status`,
    member(),
    validate("json", customStatusBodySchema),
    async (c) => {
      await setConversationCustomStatus(
        actorOf(c),
        c.req.param("conversationId"),
        c.req.valid("json").customStatusId,
      );
      return c.json({
        conversation: await getConversation(
          c.req.param("id") ?? "",
          c.req.param("conversationId"),
        ),
      });
    },
  )
  .post(
    `${conversationPath}/children`,
    member(),
    validate("json", childTicketSchema),
    async (c) => {
      const childId = await createChildTicket(
        actorOf(c),
        c.req.param("conversationId"),
        c.req.valid("json"),
      );
      return c.json(
        {
          conversation: await getConversation(c.req.param("id") ?? "", childId),
        },
        201,
      );
    },
  )
  .get(`${conversationPath}/merge-candidates`, member(), async (c) =>
    c.json({
      conversations: await listMergeCandidates(
        c.req.param("id") ?? "",
        c.req.param("conversationId"),
      ),
    }),
  )
  .post(
    `${conversationPath}/merge`,
    member(),
    validate("json", mergeBodySchema),
    async (c) => {
      await mergeConversations(
        actorOf(c),
        c.req.param("conversationId"),
        c.req.valid("json").sourceConversationId,
      );
      return c.json({
        conversation: await getConversation(
          c.req.param("id") ?? "",
          c.req.param("conversationId"),
        ),
      });
    },
  )
  .get("/custom-statuses", member(), async (c) =>
    c.json({
      customStatuses: await listCustomStatuses(c.req.param("id") ?? ""),
    }),
  )
  .post(
    "/custom-statuses",
    member(MemberRole.ADMIN),
    validate("json", createStatusSchema),
    async (c) =>
      c.json(
        {
          customStatus: await createCustomStatus(
            actorOf(c),
            c.req.valid("json"),
          ),
        },
        201,
      ),
  )
  .patch(
    "/custom-statuses/:statusId",
    member(MemberRole.ADMIN),
    validate("json", updateStatusSchema),
    async (c) =>
      c.json({
        customStatus: await updateCustomStatus(
          actorOf(c),
          c.req.param("statusId"),
          c.req.valid("json"),
        ),
      }),
  )
  .delete("/custom-statuses/:statusId", member(MemberRole.ADMIN), async (c) => {
    await deleteCustomStatus(actorOf(c), c.req.param("statusId"));
    return c.json({ success: true });
  })
  .post(
    `${conversationPath}/labels`,
    member(),
    validate("json", z.object({ labelId: id })),
    async (c) =>
      c.json({
        conversation: await addConversationLabel(
          actorOf(c),
          c.req.param("conversationId"),
          c.req.valid("json").labelId,
        ),
      }),
  )
  .delete(`${conversationPath}/labels/:labelId`, member(), async (c) =>
    c.json({
      conversation: await removeConversationLabel(
        actorOf(c),
        c.req.param("conversationId"),
        c.req.param("labelId"),
      ),
    }),
  )
  .get("/labels", member(), async (c) =>
    c.json({ labels: await listLabels(c.req.param("id") ?? "") }),
  )
  .post(
    "/labels",
    member(MemberRole.ADMIN),
    validate("json", createLabelSchema),
    async (c) =>
      c.json(
        { label: await createLabel(actorOf(c), c.req.valid("json")) },
        201,
      ),
  )
  .patch(
    "/labels/:labelId",
    member(MemberRole.ADMIN),
    validate("json", updateLabelSchema),
    async (c) =>
      c.json({
        label: await updateLabel(
          actorOf(c),
          c.req.param("labelId"),
          c.req.valid("json"),
        ),
      }),
  )
  .delete("/labels/:labelId", member(MemberRole.ADMIN), async (c) => {
    await deleteLabel(actorOf(c), c.req.param("labelId"));
    return c.json({ success: true });
  })
  .get("/canned-responses", member(), async (c) =>
    c.json({
      cannedResponses: await listCannedResponses(c.req.param("id") ?? ""),
    }),
  )
  .post(
    "/canned-responses",
    member(MemberRole.ADMIN),
    validate("json", createCannedSchema),
    async (c) =>
      c.json(
        {
          cannedResponse: await createCannedResponse(
            actorOf(c),
            c.req.valid("json"),
          ),
        },
        201,
      ),
  )
  .patch(
    "/canned-responses/:cannedResponseId",
    member(MemberRole.ADMIN),
    validate("json", updateCannedSchema),
    async (c) =>
      c.json({
        cannedResponse: await updateCannedResponse(
          actorOf(c),
          c.req.param("cannedResponseId"),
          c.req.valid("json"),
        ),
      }),
  )
  .delete(
    "/canned-responses/:cannedResponseId",
    member(MemberRole.ADMIN),
    async (c) => {
      await deleteCannedResponse(actorOf(c), c.req.param("cannedResponseId"));
      return c.json({ success: true });
    },
  )
  .get(
    "/notifications",
    member(),
    validate("query", listNotificationsQuerySchema),
    async (c) => {
      const { unread, limit } = c.req.valid("query");
      return c.json({
        notifications: await listNotifications({
          workspaceId: c.req.param("id") ?? "",
          userId: c.var.user.id,
          unreadOnly: unread,
          limit,
        }),
      });
    },
  )
  .post("/notifications/read", member(), async (c) =>
    c.json(await markNotificationsRead(actorOf(c))),
  )
  .post("/notifications/:notificationId/read", member(), async (c) =>
    c.json(
      await markNotificationsRead(actorOf(c), c.req.param("notificationId")),
    ),
  );
