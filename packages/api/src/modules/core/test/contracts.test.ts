import { describe, expect, it } from "vitest";

import {
  assertWorkspaceId,
  escalationHandoffInputSchema,
  evaluationFixtureSchema,
  generateEmbeddingInputSchema,
  parseDocumentInputSchema,
  rerankInputSchema,
  streamGenerationInputSchema,
  traceSpanInputSchema,
  UnscopedTenantVectorQueryError,
  vectorSearchQuerySchema,
} from "../contracts";

describe("P1-03: Adapter Contracts & Runtime Validators", () => {
  it("enforces non-empty workspaceId across all 8 adapter schemas", () => {
    expect(() => assertWorkspaceId("")).toThrow(UnscopedTenantVectorQueryError);
    expect(() => assertWorkspaceId("   ")).toThrow(
      UnscopedTenantVectorQueryError,
    );
    expect(assertWorkspaceId("org_123")).toBe("org_123");

    expect(
      parseDocumentInputSchema.safeParse({
        workspaceId: "",
        sourceId: "src_1",
        contentType: "application/pdf",
        filename: "doc.pdf",
      }).success,
    ).toBe(false);

    expect(
      generateEmbeddingInputSchema.safeParse({
        workspaceId: "org_1",
        texts: ["hello"],
      }).success,
    ).toBe(true);

    expect(
      vectorSearchQuerySchema.safeParse({
        workspaceId: "",
        agentId: "agt_1",
        denseVector: [0.1, 0.2],
        limit: 5,
        scoreThreshold: 0.5,
      }).success,
    ).toBe(false);

    expect(
      rerankInputSchema.safeParse({
        workspaceId: "org_1",
        query: "refund policy",
        candidates: [{ chunkId: "c1", content: "text", initialScore: 0.8 }],
        topN: 3,
        minScoreThreshold: 0.5,
      }).success,
    ).toBe(true);

    expect(
      streamGenerationInputSchema.safeParse({
        workspaceId: "org_1",
        agentId: "agt_1",
        model: "gpt-4o-mini",
        temperature: 0.2,
        maxTokens: 1000,
        messages: [{ role: "user", content: "hi" }],
        systemInstructions: "Answer from context.",
      }).success,
    ).toBe(true);

    expect(
      traceSpanInputSchema.safeParse({
        workspaceId: "org_1",
        traceId: "tr_1",
        spanName: "model.generate",
        agentId: "agt_1",
        input: { query: "test" },
        durationMs: 42,
      }).success,
    ).toBe(true);

    expect(
      evaluationFixtureSchema.safeParse({
        workspaceId: "org_1",
        id: "q01",
        question: "What is the refund window?",
        retrievedContext: ["30 days"],
        generatedAnswer: "30 days [1].",
      }).success,
    ).toBe(true);

    expect(
      escalationHandoffInputSchema.safeParse({
        workspaceId: "org_1",
        conversationId: "cnv_1",
        customer: { visitorId: "vis_1" },
        recentMessages: [
          { role: "visitor", content: "help", timestamp: new Date() },
        ],
        reason: "user_request",
      }).success,
    ).toBe(true);
  });
});
