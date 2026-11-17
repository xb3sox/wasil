import { Hono } from "hono";
import * as z from "zod";

import { and, desc, eq } from "@workspace/db";
import {
  agent,
  agentRelease,
  agentVersion,
  aiCostEvent,
  conversation,
  message,
  messageSource,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { generateId, HttpException } from "@workspace/shared/utils";

import { enforceAuth, enforceMembership, validate } from "../../middleware";
import { ConsoleTraceAdapter } from "../core/adapters/trace-adapter";
import { retrieveWorkspaceChunks } from "../retrieval/retrieval-service";
import {
  createDefaultModelGateway,
  createStaticStreamResponse,
  rewriteMultiTurnQuery,
} from "./model-gateway";
import { buildGroundedSystemPrompt } from "./prompt-builder";
import { DEFAULT_REFUSAL_PHRASE, GroundingRefusalGuard } from "./refusal-guard";

const messagePartSchema = z.object({
  type: z.string(),
  text: z.string().optional(),
});

const incomingMessageSchema = z.object({
  role: z.enum(["user", "assistant", "system"]),
  content: z.string().optional(),
  parts: z.array(messagePartSchema).optional(),
});

const chatStreamRequestSchema = z.object({
  conversationId: z.string().optional(),
  messages: z.array(incomingMessageSchema).min(1),
  minScoreThreshold: z.number().min(0).max(1).optional(),
});

function extractText(msg: z.infer<typeof incomingMessageSchema>): string {
  if (msg.content && msg.content.trim().length > 0) return msg.content.trim();
  if (msg.parts) {
    return msg.parts
      .filter((p) => p.type === "text" && typeof p.text === "string")
      .map((p) => p.text ?? "")
      .join("")
      .trim();
  }
  return "";
}

export function extractCitedIndices(text: string, maxIndex: number): number[] {
  const seen = new Set<number>();
  const regex = /\[(\d+)\]/g;
  let match = regex.exec(text);
  while (match !== null) {
    const idx = Number.parseInt(match[1] ?? "", 10);
    if (idx >= 1 && idx <= maxIndex) {
      seen.add(idx);
    }
    match = regex.exec(text);
  }
  return Array.from(seen).sort((a, b) => a - b);
}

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

      const msgs = await db
        .select()
        .from(message)
        .where(eq(message.conversationId, conv.id))
        .orderBy(message.createdAt);

      return c.json({ conversation: conv, messages: msgs });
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
      const start = Date.now();
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const userId = c.var.user.id;
      const body = c.req.valid("json");

      const [foundAgent] = await db
        .select()
        .from(agent)
        .where(and(eq(agent.id, agentId), eq(agent.workspaceId, workspaceId)))
        .limit(1);

      if (!foundAgent) {
        throw new HttpException(HttpStatusCode.NOT_FOUND, {
          code: "error.not_found",
          message: "Agent not found",
        });
      }

      let activeVersion = null;
      if (foundAgent.currentReleaseId) {
        const [rel] = await db
          .select()
          .from(agentRelease)
          .where(eq(agentRelease.id, foundAgent.currentReleaseId))
          .limit(1);
        if (rel) {
          const [ver] = await db
            .select()
            .from(agentVersion)
            .where(eq(agentVersion.id, rel.versionId))
            .limit(1);
          activeVersion = ver ?? null;
        }
      }
      if (!activeVersion) {
        const [latest] = await db
          .select()
          .from(agentVersion)
          .where(eq(agentVersion.agentId, foundAgent.id))
          .orderBy(desc(agentVersion.versionNumber))
          .limit(1);
        activeVersion = latest ?? null;
      }

      const normalizedHistory = body.messages
        .map((m) => ({
          role: m.role,
          content: extractText(m),
        }))
        .filter((m) => m.content.length > 0);

      const latestUserMessage = [...normalizedHistory]
        .reverse()
        .find((m) => m.role === "user");

      if (!latestUserMessage) {
        throw new HttpException(HttpStatusCode.BAD_REQUEST, {
          code: "chat.empty_message",
          message: "At least one non-empty user message is required",
        });
      }

      const priorHistory = normalizedHistory
        .slice(0, -1)
        .filter(
          (m): m is { role: "user" | "assistant"; content: string } =>
            m.role === "user" || m.role === "assistant",
        );

      const convId = body.conversationId || generateId();
      const [existingConv] = await db
        .select({ id: conversation.id })
        .from(conversation)
        .where(
          and(
            eq(conversation.id, convId),
            eq(conversation.workspaceId, workspaceId),
          ),
        )
        .limit(1);

      if (!existingConv) {
        await db.insert(conversation).values({
          id: convId,
          workspaceId,
          agentId: foundAgent.id,
          visitorId: userId,
          channel: "playground",
          status: "active",
        });
      }

      await db.insert(message).values({
        conversationId: convId,
        senderType: "visitor",
        content: latestUserMessage.content,
      });

      const retrievalQuery =
        priorHistory.length > 0
          ? await rewriteMultiTurnQuery({
              history: priorHistory,
              latestQuery: latestUserMessage.content,
            })
          : latestUserMessage.content;

      const retrieval = await retrieveWorkspaceChunks({
        workspaceId,
        agentId: foundAgent.id,
        query: retrievalQuery,
        scoreThreshold: body.minScoreThreshold,
      });

      const traceProvider = new ConsoleTraceAdapter();
      const traceId = `tr_${generateId()}`;

      await traceProvider.recordSpan({
        workspaceId,
        traceId,
        spanName: "vector.retrieve",
        agentId: foundAgent.id,
        input: { query: retrievalQuery },
        output: {
          matchesCount: retrieval.chunks.length,
          maxDenseScore: retrieval.maxDenseScore,
        },
        durationMs: retrieval.retrievalMs,
      });

      const refusalGuard = new GroundingRefusalGuard();
      const refusalPhrase =
        activeVersion?.refusalPhrase ?? DEFAULT_REFUSAL_PHRASE;
      const refusal = refusalGuard.evaluate({
        query: latestUserMessage.content,
        chunks: retrieval.chunks,
        refusalPhrase,
        minDenseScore: body.minScoreThreshold,
      });

      if (refusal.shouldRefuse) {
        const res = createStaticStreamResponse(
          refusal.refusalText,
          async () => {
            await db.insert(message).values({
              conversationId: convId,
              senderType: "agent",
              content: refusal.refusalText,
              isRefusal: true,
              latencyMs: Date.now() - start,
            });
            await traceProvider.recordSpan({
              workspaceId,
              traceId,
              spanName: "guardrail.evaluate",
              agentId: foundAgent.id,
              input: { query: latestUserMessage.content },
              output: { refused: true, reason: refusal.reason },
              durationMs: Date.now() - start,
            });
          },
        );
        res.headers.set("X-Conversation-Id", convId);
        res.headers.set("X-Refusal", "true");
        return res;
      }

      const systemInstructions = buildGroundedSystemPrompt({
        baseInstructions:
          activeVersion?.systemPrompt ??
          "You are a helpful customer support assistant.",
        refusalPhrase,
        chunks: retrieval.chunks,
      });

      const modelName = activeVersion?.modelName ?? "gpt-4o-mini";
      const gateway = createDefaultModelGateway();

      const streamOutput = await gateway.streamText({
        workspaceId,
        agentId: foundAgent.id,
        model: modelName,
        temperature: activeVersion?.temperature ?? 0.2,
        maxTokens: activeVersion?.maxTokens ?? 1000,
        systemInstructions,
        messages: [
          ...priorHistory,
          { role: "user", content: latestUserMessage.content },
        ],
        abortSignal: c.req.raw.signal,
        onFinish: async ({
          text,
          promptTokens,
          completionTokens,
          durationMs,
        }) => {
          const [savedMsg] = await db
            .insert(message)
            .values({
              conversationId: convId,
              senderType: "agent",
              content: text,
              isRefusal: false,
              promptTokens,
              completionTokens,
              latencyMs: durationMs,
            })
            .returning({ id: message.id });

          const cited = extractCitedIndices(text, retrieval.chunks.length);
          const sourceIndices =
            cited.length > 0 ? cited : retrieval.chunks.length > 0 ? [1] : [];

          if (savedMsg && sourceIndices.length > 0) {
            const sourceRows = sourceIndices
              .map((citationIdx) => {
                const chunk = retrieval.chunks[citationIdx - 1];
                if (!chunk) return null;
                return {
                  messageId: savedMsg.id,
                  chunkId: chunk.chunkId,
                  quotedContent: chunk.content.slice(0, 1000),
                  similarityScore: chunk.denseScore ?? chunk.score,
                  citationIndex: citationIdx,
                };
              })
              .filter((r): r is NonNullable<typeof r> => r !== null);

            if (sourceRows.length > 0) {
              await db.insert(messageSource).values(sourceRows);
            }
          }

          const estimatedCostUsd = gateway.calculateCost(
            modelName,
            promptTokens,
            completionTokens,
          );

          await db.insert(aiCostEvent).values({
            workspaceId,
            agentId: foundAgent.id,
            model: modelName,
            promptTokens,
            completionTokens,
            estimatedCostUsd: estimatedCostUsd.toFixed(6),
          });

          await traceProvider.recordSpan({
            workspaceId,
            traceId,
            spanName: "model.generate",
            agentId: foundAgent.id,
            model: modelName,
            tokenCount: { prompt: promptTokens, completion: completionTokens },
            input: { query: latestUserMessage.content },
            output: { citedIndices: sourceIndices, estimatedCostUsd },
            durationMs,
          });
        },
      });

      const response = streamOutput.toUIMessageStreamResponse();
      response.headers.set("X-Conversation-Id", convId);
      response.headers.set(
        "X-Retrieved-Chunks",
        String(retrieval.chunks.length),
      );
      return response;
    },
  );
