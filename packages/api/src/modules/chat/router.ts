import { Hono } from "hono";
import * as z from "zod";

import { and, desc, eq, inArray } from "@workspace/db";
import {
  agent,
  agentRelease,
  agentVersion,
  aiCostEvent,
  conversation,
  dataSource,
  documentChunk,
  message,
  messageSource,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { generateId, HttpException } from "@workspace/shared/utils";

import { enforceAuth, enforceMembership, validate } from "../../middleware";
import { createTraceProvider } from "../core/adapters/trace-adapter";
import {
  DEFAULT_CALIBRATED_THRESHOLD,
  retrieveWorkspaceChunks,
} from "../retrieval/retrieval-service";
import {
  createDefaultModelGateway,
  createStaticStreamResponse,
  rewriteMultiTurnQuery,
} from "./model-gateway";
import { buildGroundedSystemPrompt } from "./prompt-builder";
import {
  createGroundingRefusalGuard,
  DEFAULT_REFUSAL_PHRASE,
} from "./refusal-guard";

import type { TraceSpanInput } from "../core/contracts";

const messagePartSchema = z.object({
  type: z.string().max(64),
  text: z.string().max(8000).optional(),
});

const incomingMessageSchema = z.object({
  role: z.enum(["user", "assistant", "system"]),
  content: z.string().max(8000).optional(),
  parts: z.array(messagePartSchema).max(20).optional(),
});

const chatStreamRequestSchema = z.object({
  conversationId: z.string().min(1).max(128).optional(),
  messages: z.array(incomingMessageSchema).min(1).max(50),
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

function dispatchSpanNonBlocking(
  traceProvider: ReturnType<typeof createTraceProvider>,
  span: TraceSpanInput,
): void {
  void traceProvider.recordSpan(span).catch(() => undefined);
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

      const messageIds = msgs.map((m) => m.id);
      const sourcesByMessageId = new Map<
        string,
        Array<{
          id: string;
          citationIndex: number;
          quotedContent: string;
          similarityScore: number;
          sourceName: string | null;
          pageNumber: number | null;
        }>
      >();

      if (messageIds.length > 0) {
        const sourceRows = await db
          .select({
            id: messageSource.id,
            messageId: messageSource.messageId,
            citationIndex: messageSource.citationIndex,
            quotedContent: messageSource.quotedContent,
            similarityScore: messageSource.similarityScore,
            sourceName: dataSource.name,
            pageNumber: documentChunk.pageNumber,
          })
          .from(messageSource)
          .leftJoin(documentChunk, eq(documentChunk.id, messageSource.chunkId))
          .leftJoin(dataSource, eq(dataSource.id, documentChunk.sourceId))
          .where(inArray(messageSource.messageId, messageIds));

        for (const row of sourceRows) {
          const list = sourcesByMessageId.get(row.messageId) ?? [];
          list.push({
            id: row.id,
            citationIndex: row.citationIndex,
            quotedContent: row.quotedContent,
            similarityScore: row.similarityScore,
            sourceName: row.sourceName,
            pageNumber: row.pageNumber,
          });
          sourcesByMessageId.set(row.messageId, list);
        }
      }

      const enrichedMessages = msgs.map((m) => ({
        ...m,
        sources: (sourcesByMessageId.get(m.id) ?? []).sort(
          (a, b) => a.citationIndex - b.citationIndex,
        ),
      }));

      return c.json({ conversation: conv, messages: enrichedMessages });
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

      let convId: string;
      if (body.conversationId) {
        const [existingConv] = await db
          .select({
            id: conversation.id,
            workspaceId: conversation.workspaceId,
            agentId: conversation.agentId,
          })
          .from(conversation)
          .where(eq(conversation.id, body.conversationId))
          .limit(1);

        if (
          existingConv &&
          (existingConv.workspaceId !== workspaceId ||
            existingConv.agentId !== foundAgent.id)
        ) {
          throw new HttpException(HttpStatusCode.NOT_FOUND, {
            code: "error.not_found",
            message: "Conversation not found",
          });
        }

        if (!existingConv) {
          await db.insert(conversation).values({
            id: body.conversationId,
            workspaceId,
            agentId: foundAgent.id,
            visitorId: userId,
            channel: "playground",
            status: "active",
          });
        }
        convId = body.conversationId;
      } else {
        convId = generateId();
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

      const calibratedThreshold = Math.max(
        body.minScoreThreshold ?? DEFAULT_CALIBRATED_THRESHOLD,
        DEFAULT_CALIBRATED_THRESHOLD,
      );

      const retrieval = await retrieveWorkspaceChunks({
        workspaceId,
        agentId: foundAgent.id,
        query: retrievalQuery,
        scoreThreshold: calibratedThreshold,
      });

      const traceProvider = createTraceProvider();
      const traceId = `tr_${generateId()}`;

      dispatchSpanNonBlocking(traceProvider, {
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

      const refusalGuard = createGroundingRefusalGuard();
      const refusalPhrase =
        activeVersion?.refusalPhrase ?? DEFAULT_REFUSAL_PHRASE;
      const refusal = refusalGuard.evaluate({
        query: latestUserMessage.content,
        history: priorHistory,
        chunks: retrieval.chunks,
        refusalPhrase,
        minDenseScore: calibratedThreshold,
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
            const totalDurationMs = Date.now() - start;
            dispatchSpanNonBlocking(traceProvider, {
              workspaceId,
              traceId,
              spanName: "guardrail.evaluate",
              agentId: foundAgent.id,
              input: { query: latestUserMessage.content },
              output: { refused: true, reason: refusal.reason },
              durationMs: totalDurationMs,
            });
            dispatchSpanNonBlocking(traceProvider, {
              workspaceId,
              traceId,
              spanName: "chat.request",
              agentId: foundAgent.id,
              input: {
                conversationId: convId,
                query: latestUserMessage.content,
              },
              output: { refused: true },
              durationMs: totalDurationMs,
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
      const generationRequestedAt = Date.now();
      let ttftMs: number | undefined;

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
          const normalizedText = text.trim();
          const isModelRefusal = normalizedText === refusalPhrase.trim();
          const cited = isModelRefusal
            ? []
            : extractCitedIndices(text, retrieval.chunks.length);

          const [savedMsg] = await db
            .insert(message)
            .values({
              conversationId: convId,
              senderType: "agent",
              content: text,
              isRefusal: isModelRefusal,
              promptTokens,
              completionTokens,
              latencyMs: durationMs,
            })
            .returning({ id: message.id });

          if (savedMsg && cited.length > 0) {
            const sourceRows = cited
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

          dispatchSpanNonBlocking(traceProvider, {
            workspaceId,
            traceId,
            spanName: "model.generate",
            agentId: foundAgent.id,
            model: modelName,
            tokenCount: { prompt: promptTokens, completion: completionTokens },
            input: { query: latestUserMessage.content },
            output: {
              citedIndices: cited,
              estimatedCostUsd,
              ttftMs: ttftMs ?? Date.now() - start,
            },
            durationMs,
          });
          dispatchSpanNonBlocking(traceProvider, {
            workspaceId,
            traceId,
            spanName: "chat.request",
            agentId: foundAgent.id,
            model: modelName,
            tokenCount: { prompt: promptTokens, completion: completionTokens },
            input: {
              conversationId: convId,
              query: latestUserMessage.content,
            },
            output: {
              refused: isModelRefusal,
              citedIndices: cited,
              estimatedCostUsd,
              ttftMs: ttftMs ?? Date.now() - start,
            },
            durationMs: Date.now() - start,
          });
        },
      });

      ttftMs = Date.now() - generationRequestedAt;

      const response = streamOutput.toUIMessageStreamResponse();
      response.headers.set("X-Conversation-Id", convId);
      response.headers.set(
        "X-Retrieved-Chunks",
        String(retrieval.chunks.length),
      );
      return response;
    },
  );
