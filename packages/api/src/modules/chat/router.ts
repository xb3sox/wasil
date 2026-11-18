import { Hono } from "hono";

import { and, desc, eq } from "@workspace/db";
import { conversation } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { enforceAuth, enforceMembership, validate } from "../../middleware";
import {
  assertAgentInWorkspace,
  chatStreamRequestSchema,
  escalateRequestSchema,
  executeConversationEscalation,
  executeGroundedChatTurn,
  extractCitedIndices,
  getEnrichedConversationMessages,
} from "./service";

export { extractCitedIndices };

export const chatRouter = new Hono()
  .use(enforceAuth)
  .get(
    "/conversations",
    (c, next) =>
      enforceMembership({
        organizationId: c.req.param("id") ?? "",
      })(c, next),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      await assertAgentInWorkspace(workspaceId, agentId);

      const rows = await db
        .select()
        .from(conversation)
        .where(
          and(
            eq(conversation.workspaceId, workspaceId),
            eq(conversation.agentId, agentId),
          ),
        )
        .orderBy(desc(conversation.updatedAt))
        .limit(50);

      return c.json({ conversations: rows });
    },
  )
  .get(
    "/conversations/:conversationId",
    (c, next) =>
      enforceMembership({
        organizationId: c.req.param("id") ?? "",
      })(c, next),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const conversationId = c.req.param("conversationId") ?? "";

      const [conv] = await db
        .select()
        .from(conversation)
        .where(
          and(
            eq(conversation.id, conversationId),
            eq(conversation.workspaceId, workspaceId),
            eq(conversation.agentId, agentId),
          ),
        )
        .limit(1);

      if (!conv) {
        throw new HttpException(HttpStatusCode.NOT_FOUND, {
          code: "error.not_found",
          message: "Conversation not found",
        });
      }

      const enrichedMessages = await getEnrichedConversationMessages({
        conversationId: conv.id,
      });

      return c.json({ conversation: conv, messages: enrichedMessages });
    },
  )
  .post(
    "/conversations/:conversationId/escalate",
    (c, next) =>
      enforceMembership({
        organizationId: c.req.param("id") ?? "",
      })(c, next),
    validate("json", escalateRequestSchema),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const conversationId = c.req.param("conversationId") ?? "";
      const body = c.req.valid("json");

      const availableAgentsOverride =
        body.simulateOffline === true
          ? 0
          : body.simulateOffline === false
            ? 1
            : undefined;

      const result = await executeConversationEscalation({
        workspaceId,
        agentId,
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
    "/stream",
    (c, next) =>
      enforceMembership({
        organizationId: c.req.param("id") ?? "",
      })(c, next),
    validate("json", chatStreamRequestSchema),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const userId = c.var.user.id;
      const body = c.req.valid("json");

      const foundAgent = await assertAgentInWorkspace(workspaceId, agentId);

      return executeGroundedChatTurn({
        foundAgent,
        workspaceId,
        visitorId: userId,
        channel: "playground",
        conversationId: body.conversationId,
        minScoreThreshold: body.minScoreThreshold,
        messages: body.messages,
        abortSignal: c.req.raw.signal,
      });
    },
  );
