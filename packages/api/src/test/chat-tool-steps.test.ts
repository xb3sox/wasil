/**
 * Issue #45 (PR #440 review): a model that keeps calling tools cannot end
 * the turn on a tool step. The last allowed step is offered no tool calls
 * (toolChoice none), so it must reply in text. No real provider.
 */
import { jsonSchema, simulateReadableStream, tool } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";

import {
  createVercelModelGateway,
  MAX_TOOL_STEPS,
} from "../modules/chat/model-gateway";

type CallOptions = Parameters<MockLanguageModelV4["doStream"]>[0];

const usage = {
  inputTokens: {
    total: 10,
    noCache: 10,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};

describe("chat tool steps", () => {
  it("the last allowed step offers no tool calls, so the turn ends in text", async () => {
    const calls: CallOptions[] = [];
    let executed = 0;
    const model = new MockLanguageModelV4({
      doStream: async (options: CallOptions) => {
        calls.push(options);
        // A model that always retries the tool, unless it may not.
        const stream =
          options.toolChoice?.type === "none"
            ? simulateReadableStream({
                chunks: [
                  { type: "text-start" as const, id: "t" },
                  {
                    type: "text-delta" as const,
                    id: "t",
                    delta: "The lookup is not working right now.",
                  },
                  { type: "text-end" as const, id: "t" },
                  {
                    type: "finish" as const,
                    finishReason: { unified: "stop" as const, raw: undefined },
                    usage,
                  },
                ],
              })
            : simulateReadableStream({
                chunks: [
                  {
                    type: "tool-call" as const,
                    toolCallId: `call_${calls.length}`,
                    toolName: "lookup",
                    input: "{}",
                  },
                  {
                    type: "finish" as const,
                    finishReason: {
                      unified: "tool-calls" as const,
                      raw: undefined,
                    },
                    usage,
                  },
                ],
              });
        return { stream };
      },
    });
    const out = await createVercelModelGateway(() => model).streamText({
      workspaceId: "org_tool_steps",
      agentId: "agt_tool_steps",
      model: "gpt-4o-mini",
      temperature: 0.2,
      maxTokens: 100,
      systemInstructions: "S",
      messages: [{ role: "user", content: "Where is my order?" }],
      tools: {
        lookup: tool({
          description: "Looks up an order",
          inputSchema: jsonSchema<Record<string, never>>({
            type: "object",
            properties: {},
          }),
          execute: async () => {
            executed++;
            return { status: "failed" };
          },
        }),
      },
    });
    let text = "";
    for await (const delta of out.textStream) text += delta;

    expect(calls).toHaveLength(MAX_TOOL_STEPS);
    expect(calls.at(-1)?.toolChoice).toEqual({ type: "none" });
    expect(calls.slice(0, -1).map((c) => c.toolChoice?.type)).not.toContain(
      "none",
    );
    expect(executed).toBe(MAX_TOOL_STEPS - 1);
    expect(text).toBe("The lookup is not working right now.");
  });
});
