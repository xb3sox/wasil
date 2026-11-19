import { Hono } from "hono";
import { cors } from "hono/cors";
import * as z from "zod";

import { and, eq } from "@workspace/db";
import {
  agent,
  allowedDomain,
  auditEvent,
  conversation,
  lead,
  organization,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode, NodeEnv } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { env } from "../../env";
import { localize, validate } from "../../middleware";
import { onError } from "../../utils/on-error";
import {
  parseIncomingAttachmentPayload,
  uploadConversationAttachment,
} from "../chat/attachments";
import {
  evaluateBusinessHours,
  executeConversationEscalation,
  executeGroundedChatTurn,
  getEnrichedConversationMessages,
  incomingMessageSchema,
  messageFeedbackInputSchema,
  submitMessageFeedback,
  verifyVisitorToken,
} from "../chat/service";

const widgetChatStreamSchema = z.object({
  conversationId: z.string().min(1).max(128).optional(),
  visitorId: z.string().min(1).max(128).optional(),
  channel: z.enum(["widget", "hosted"]).default("widget"),
  messages: z.array(incomingMessageSchema).min(1).max(50),
  attachmentIds: z.array(z.string().min(1).max(128)).max(3).optional(),
});

const widgetEscalateSchema = z.object({
  reason: z
    .enum(["user_request", "frustration_detected", "unsupported_query"])
    .default("user_request"),
  visitorEmail: z.string().email().optional(),
  visitorName: z.string().trim().max(120).optional(),
});

const widgetLeadSchema = z.object({
  email: z.string().trim().email(),
  name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  company: z.string().trim().max(120).optional(),
  metadata: z
    .record(
      z.string().max(64),
      z.union([z.string().max(500), z.number(), z.boolean(), z.null()]),
    )
    .refine((obj) => Object.keys(obj).length <= 20, "Maximum 20 metadata keys")
    .optional(),
});

function getAppOrigin(): string | null {
  const raw =
    env.URL ??
    (env.NODE_ENV === NodeEnv.PRODUCTION ? undefined : "http://localhost:3000");
  if (!raw) return null;
  try {
    return new URL(raw).origin.toLowerCase();
  } catch {
    return null;
  }
}

function matchesAllowedDomain(
  pattern: string,
  host: string,
  hostnameWithoutPort: string | null,
): boolean {
  const normalized = pattern.trim().toLowerCase();
  if (!normalized) return false;

  if (normalized.startsWith("*.")) {
    const suffix = normalized.slice(2);
    if (!suffix) return false;
    return (
      host === suffix ||
      host.endsWith(`.${suffix}`) ||
      (hostnameWithoutPort !== null &&
        (hostnameWithoutPort === suffix ||
          hostnameWithoutPort.endsWith(`.${suffix}`)))
    );
  }

  return (
    normalized === host ||
    (hostnameWithoutPort !== null && normalized === hostnameWithoutPort)
  );
}

export async function assertWidgetOriginAllowed(
  agentId: string,
  method: string,
  originHeader?: string,
  refererHeader?: string,
): Promise<void> {
  const candidate =
    method.toUpperCase() === "POST"
      ? originHeader
      : (originHeader ?? refererHeader);

  if (!candidate) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "widget.origin_not_allowed",
      message: "Origin header is required",
    });
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(candidate);
  } catch {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "widget.origin_not_allowed",
      message: "Origin is not valid",
    });
  }

  if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "widget.origin_not_allowed",
      message: "Origin protocol must be HTTP or HTTPS",
    });
  }

  const appOrigin = getAppOrigin();
  if (appOrigin && parsedUrl.origin.toLowerCase() === appOrigin) {
    return;
  }

  const domains = await db
    .select({ domain: allowedDomain.domain })
    .from(allowedDomain)
    .where(eq(allowedDomain.agentId, agentId));

  if (domains.length === 0) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "widget.origin_not_allowed",
      message: "No allowed domains configured for external embedding",
    });
  }

  const host = parsedUrl.host.toLowerCase();
  const hostnameWithoutPort =
    parsedUrl.port.length > 0 ? null : parsedUrl.hostname.toLowerCase();

  const allowed = domains.some((entry) =>
    matchesAllowedDomain(entry.domain, host, hostnameWithoutPort),
  );

  if (!allowed) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "widget.origin_not_allowed",
      message: "Origin is not in the agent domain allowlist",
    });
  }
}

async function getActiveAgentOrThrow(agentId: string) {
  const [found] = await db
    .select()
    .from(agent)
    .where(and(eq(agent.id, agentId), eq(agent.status, "active")))
    .limit(1);

  if (!found) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.not_found",
      message: "Agent not found",
    });
  }

  return found;
}

async function requireWidgetConversationAuth(input: {
  foundAgent: typeof agent.$inferSelect;
  conversationId: string;
  visitorToken?: string;
}) {
  const [conv] = await db
    .select()
    .from(conversation)
    .where(
      and(
        eq(conversation.id, input.conversationId),
        eq(conversation.agentId, input.foundAgent.id),
        eq(conversation.workspaceId, input.foundAgent.workspaceId),
      ),
    )
    .limit(1);

  if (!conv) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.not_found",
      message: "Conversation not found",
    });
  }

  if (conv.channel === "playground") {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "widget.channel_forbidden",
      message: "Internal playground conversations are not public",
    });
  }

  const verifiedVisitorId = verifyVisitorToken(
    input.foundAgent.id,
    conv.id,
    input.visitorToken,
  );
  if (!verifiedVisitorId || verifiedVisitorId !== conv.visitorId) {
    throw new HttpException(HttpStatusCode.UNAUTHORIZED, {
      code: "widget.invalid_visitor_token",
      message: "Invalid or missing visitor session token",
    });
  }

  return conv;
}

function serializePublicAgent(found: typeof agent.$inferSelect) {
  return {
    id: found.id,
    name: found.name,
    slug: found.slug,
    description: found.description,
    visionEnabled: found.visionEnabled,
    branding: found.branding ?? {
      primaryColor: "#2563eb",
      position: "bottom-right" as const,
      showPoweredBy: true,
    },
    suggestedPrompts: found.suggestedPrompts ?? [],
    businessHoursStatus: evaluateBusinessHours(found.businessHours),
  };
}

export const widgetRouter = new Hono()
  .use(
    cors({
      origin: "*",
      allowHeaders: ["Content-Type", "Last-Event-ID", "X-Visitor-Token"],
      exposeHeaders: [
        "X-Conversation-Id",
        "X-Visitor-Token",
        "X-Escalated",
        "X-Refusal",
        "X-Out-Of-Hours",
        "X-Quota-Exceeded",
        "X-Retrieved-Chunks",
      ],
      maxAge: 3600,
      credentials: false,
    }),
  )
  .use(localize)
  .onError(onError)
  .get("/by-slug/:slug", async (c) => {
    const slug = c.req.param("slug") ?? "";
    const workspaceSlug = c.req.query("workspace")?.trim();

    const matches = workspaceSlug
      ? await db
          .select({ found: agent })
          .from(agent)
          .innerJoin(organization, eq(organization.id, agent.workspaceId))
          .where(
            and(
              eq(agent.slug, slug),
              eq(organization.slug, workspaceSlug),
              eq(agent.status, "active"),
            ),
          )
          .limit(1)
      : await db
          .select({ found: agent })
          .from(agent)
          .where(and(eq(agent.slug, slug), eq(agent.status, "active")))
          .limit(2);

    if (matches.length === 0) {
      throw new HttpException(HttpStatusCode.NOT_FOUND, {
        code: "error.not_found",
        message: "Agent not found",
      });
    }

    if (!workspaceSlug && matches.length > 1) {
      throw new HttpException(HttpStatusCode.CONFLICT, {
        code: "widget.ambiguous_slug",
        message:
          "Multiple active agents share this slug; specify workspace slug",
      });
    }

    const found = matches[0]?.found;
    if (!found) {
      throw new HttpException(HttpStatusCode.NOT_FOUND, {
        code: "error.not_found",
        message: "Agent not found",
      });
    }

    return c.json({ agent: serializePublicAgent(found) });
  })
  .get("/by-workspace/:workspaceSlug/:agentSlug", async (c) => {
    const workspaceSlug = c.req.param("workspaceSlug") ?? "";
    const agentSlug = c.req.param("agentSlug") ?? "";

    const [match] = await db
      .select({ found: agent })
      .from(agent)
      .innerJoin(organization, eq(organization.id, agent.workspaceId))
      .where(
        and(
          eq(organization.slug, workspaceSlug),
          eq(agent.slug, agentSlug),
          eq(agent.status, "active"),
        ),
      )
      .limit(1);

    if (!match) {
      throw new HttpException(HttpStatusCode.NOT_FOUND, {
        code: "error.not_found",
        message: "Agent not found",
      });
    }

    return c.json({ agent: serializePublicAgent(match.found) });
  })
  .get("/:agentId/config", async (c) => {
    const agentId = c.req.param("agentId") ?? "";
    const found = await getActiveAgentOrThrow(agentId);

    await assertWidgetOriginAllowed(
      found.id,
      c.req.method,
      c.req.header("origin"),
      c.req.header("referer"),
    );

    return c.json({ agent: serializePublicAgent(found) });
  })
  .get("/:agentId/conversations/:conversationId/messages", async (c) => {
    const agentId = c.req.param("agentId") ?? "";
    const conversationId = c.req.param("conversationId") ?? "";
    const found = await getActiveAgentOrThrow(agentId);

    await assertWidgetOriginAllowed(
      found.id,
      c.req.method,
      c.req.header("origin"),
      c.req.header("referer"),
    );

    const conv = await requireWidgetConversationAuth({
      foundAgent: found,
      conversationId,
      visitorToken: c.req.header("x-visitor-token"),
    });

    const afterMessageId =
      c.req.query("afterMessageId") ?? c.req.header("last-event-id");

    const messages = await getEnrichedConversationMessages({
      conversationId: conv.id,
      workspaceId: found.workspaceId,
      afterMessageId: afterMessageId ?? undefined,
    });

    return c.json({
      conversationId: conv.id,
      status: conv.status,
      messages,
    });
  })
  .post(
    "/:agentId/chat/stream",
    validate("json", widgetChatStreamSchema),
    async (c) => {
      const agentId = c.req.param("agentId") ?? "";
      const body = c.req.valid("json");
      const found = await getActiveAgentOrThrow(agentId);

      await assertWidgetOriginAllowed(
        found.id,
        c.req.method,
        c.req.header("origin"),
        c.req.header("referer"),
      );

      return executeGroundedChatTurn({
        foundAgent: found,
        workspaceId: found.workspaceId,
        visitorId: body.visitorId ?? "",
        visitorToken: c.req.header("x-visitor-token"),
        requireVisitorToken: true,
        channel: body.channel,
        conversationId: body.conversationId,
        attachmentIds: body.attachmentIds,
        messages: body.messages,
        abortSignal: c.req.raw.signal,
      });
    },
  )
  .post("/:agentId/conversations/:conversationId/attachments", async (c) => {
    const agentId = c.req.param("agentId") ?? "";
    const conversationId = c.req.param("conversationId") ?? "";
    const found = await getActiveAgentOrThrow(agentId);

    await assertWidgetOriginAllowed(
      found.id,
      c.req.method,
      c.req.header("origin"),
      c.req.header("referer"),
    );

    const conv = await requireWidgetConversationAuth({
      foundAgent: found,
      conversationId,
      visitorToken: c.req.header("x-visitor-token"),
    });

    const payload = await parseIncomingAttachmentPayload(c);
    const result = await uploadConversationAttachment({
      workspaceId: found.workspaceId,
      agentId: found.id,
      conversationId: conv.id,
      conversationStatus: conv.status,
      filename: payload.filename,
      claimedContentType: payload.claimedContentType,
      buffer: payload.buffer,
      visionEnabled: found.visionEnabled,
      actorType: "system",
    });

    return c.json(result, 201);
  })
  .post(
    "/:agentId/conversations/:conversationId/escalate",
    validate("json", widgetEscalateSchema),
    async (c) => {
      const agentId = c.req.param("agentId") ?? "";
      const conversationId = c.req.param("conversationId") ?? "";
      const body = c.req.valid("json");
      const found = await getActiveAgentOrThrow(agentId);

      await assertWidgetOriginAllowed(
        found.id,
        c.req.method,
        c.req.header("origin"),
        c.req.header("referer"),
      );

      await requireWidgetConversationAuth({
        foundAgent: found,
        conversationId,
        visitorToken: c.req.header("x-visitor-token"),
      });

      let availableAgentsOverride: number | undefined;
      if (env.NODE_ENV !== NodeEnv.PRODUCTION) {
        const rawOverride = c.req.header("x-test-available-agents");
        if (rawOverride !== undefined && /^\d+$/.test(rawOverride)) {
          availableAgentsOverride = Number.parseInt(rawOverride, 10);
        }
      }

      const result = await executeConversationEscalation({
        workspaceId: found.workspaceId,
        agentId: found.id,
        conversationId,
        reason: body.reason,
        visitorEmail: body.visitorEmail,
        visitorName: body.visitorName,
        availableAgentsOverride,
      });

      return c.json(result, 200);
    },
  )
  .post(
    "/:agentId/conversations/:conversationId/leads",
    validate("json", widgetLeadSchema),
    async (c) => {
      const agentId = c.req.param("agentId") ?? "";
      const conversationId = c.req.param("conversationId") ?? "";
      const body = c.req.valid("json");
      const found = await getActiveAgentOrThrow(agentId);

      await assertWidgetOriginAllowed(
        found.id,
        c.req.method,
        c.req.header("origin"),
        c.req.header("referer"),
      );

      const conv = await requireWidgetConversationAuth({
        foundAgent: found,
        conversationId,
        visitorToken: c.req.header("x-visitor-token"),
      });

      if (conv.status === "closed") {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "chat.conversation_closed",
          message: "Conversation is closed",
        });
      }

      const normalizedEmail = body.email.toLowerCase();

      const { savedLead, isUpdate } = await db.transaction(async (tx) => {
        const [existingLead] = await tx
          .select()
          .from(lead)
          .where(
            and(
              eq(lead.workspaceId, found.workspaceId),
              eq(lead.conversationId, conv.id),
              eq(lead.email, normalizedEmail),
            ),
          )
          .limit(1);

        if (existingLead) {
          const [updated] = await tx
            .update(lead)
            .set({
              name: body.name ?? existingLead.name,
              phone: body.phone ?? existingLead.phone,
              company: body.company ?? existingLead.company,
              metadata: body.metadata ?? existingLead.metadata,
            })
            .where(eq(lead.id, existingLead.id))
            .returning();
          return { savedLead: updated, isUpdate: true };
        }

        const [inserted] = await tx
          .insert(lead)
          .values({
            workspaceId: found.workspaceId,
            agentId: found.id,
            conversationId: conv.id,
            visitorId: conv.visitorId,
            email: normalizedEmail,
            name: body.name,
            phone: body.phone,
            company: body.company,
            metadata: body.metadata,
          })
          .returning();

        await tx
          .update(conversation)
          .set({ leadCaptured: true })
          .where(eq(conversation.id, conv.id));

        if (inserted) {
          await tx.insert(auditEvent).values({
            workspaceId: found.workspaceId,
            actorType: "system",
            action: "lead.captured",
            resourceType: "lead",
            resourceId: inserted.id,
            diff: {
              conversationId: conv.id,
              hasCompany: Boolean(body.company),
            },
          });
        }

        return { savedLead: inserted, isUpdate: false };
      });

      return c.json({ lead: savedLead }, isUpdate ? 200 : 201);
    },
  )
  .post(
    "/:agentId/conversations/:conversationId/messages/:messageId/feedback",
    validate("json", messageFeedbackInputSchema),
    async (c) => {
      const agentId = c.req.param("agentId") ?? "";
      const conversationId = c.req.param("conversationId") ?? "";
      const messageId = c.req.param("messageId") ?? "";
      const body = c.req.valid("json");
      const found = await getActiveAgentOrThrow(agentId);

      await assertWidgetOriginAllowed(
        found.id,
        c.req.method,
        c.req.header("origin"),
        c.req.header("referer"),
      );

      const conv = await requireWidgetConversationAuth({
        foundAgent: found,
        conversationId,
        visitorToken: c.req.header("x-visitor-token"),
      });

      const saved = await submitMessageFeedback({
        workspaceId: found.workspaceId,
        agentId: found.id,
        conversationId: conv.id,
        messageId,
        rating: body.rating,
        comment: body.comment,
      });

      return c.json({ feedback: saved }, 200);
    },
  );
