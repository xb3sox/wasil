/**
 * Issue #364: the chat agent calls the workspace's enabled HTTP actions as
 * tools. Runs the real gateway (mock model: a tool call, then the answer)
 * against the real executor and database; the action's HTTP request is
 * mocked. Covers success, failure and permission denial, and that each call
 * is logged on the conversation.
 */
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { and, eq } from "@workspace/db";
import {
  agent,
  agentTool,
  conversation,
  organization,
  toolInvocation,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { generateId } from "@workspace/shared/utils";

import {
  buildChatActionToolSet,
  CHAT_ACTION_MAX_STEPS,
  loadChatActionTools,
} from "../modules/chat/action-tools";
import { createVercelModelGateway } from "../modules/chat/model-gateway";
import { buildGroundedSystemPrompt } from "../modules/chat/prompt-builder";

import type { ChatActionCall } from "../modules/chat/action-tools";
import type { SafeHttpDeps } from "../modules/core/safe-http";
import type { HttpActionToolConfig } from "@workspace/db/schema";

const RUN = generateId().slice(0, 8).toLowerCase();
const orgId = `org_i364_${RUN}`;
const agentId = `agt_i364_${RUN}`;
const otherAgentId = `agt_i364b_${RUN}`;
const convId = `conv_i364_${RUN}`;

const USAGE = {
  inputTokens: {
    total: 10,
    noCache: 10,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};

const lookupConfig: HttpActionToolConfig = {
  kind: "http_action",
  method: "GET",
  urlTemplate: "https://api.shop.example/orders/{{orderId}}",
  allowedHosts: ["api.shop.example"],
};

const orderSchema = {
  properties: { orderId: { type: "string" as const, required: true } },
};

const toolIds = {
  lookup: `tool_lookup_${RUN}`,
  refund: `tool_refund_${RUN}`,
  disabled: `tool_disabled_${RUN}`,
  mcp: `tool_mcp_${RUN}`,
  otherAgent: `tool_other_${RUN}`,
};

function httpDeps(respond: () => Promise<{ status: number; body: unknown }>): {
  safeHttpDeps: SafeHttpDeps;
  urls: string[];
} {
  const urls: string[] = [];
  return {
    urls,
    safeHttpDeps: {
      resolveDns: async () => [{ address: "93.184.216.34", family: 4 }],
      requestImpl: async (req) => {
        urls.push(req.url.toString());
        const { status, body } = await respond();
        return {
          status,
          headers: { "content-type": "application/json" },
          bodyBuffer: Buffer.from(JSON.stringify(body)),
        };
      },
    },
  };
}

/** Step 1 calls `toolName`; step 2 answers. Records each step's prompt. */
function toolCallingModel(toolName: string, args: Record<string, unknown>) {
  const prompts: unknown[] = [];
  const model = new MockLanguageModelV4({
    doStream: async ({ prompt }) => {
      prompts.push(prompt);
      const first = prompts.length === 1;
      const chunks = first
        ? [
            {
              type: "tool-call" as const,
              toolCallId: "call_1",
              toolName,
              input: JSON.stringify(args),
            },
            {
              type: "finish" as const,
              finishReason: { unified: "tool-calls" as const, raw: undefined },
              usage: USAGE,
            },
          ]
        : [
            { type: "text-start" as const, id: "t" },
            { type: "text-delta" as const, id: "t", delta: "Done." },
            { type: "text-end" as const, id: "t" },
            {
              type: "finish" as const,
              finishReason: { unified: "stop" as const, raw: undefined },
              usage: USAGE,
            },
          ];
      return {
        stream: new ReadableStream({
          start(controller) {
            for (const chunk of chunks) controller.enqueue(chunk);
            controller.close();
          },
        }),
      };
    },
  });
  return { model, prompts };
}

async function runTurn(input: {
  toolName: string;
  args: Record<string, unknown>;
  deps: { safeHttpDeps: SafeHttpDeps };
  /** Read the visitor's SSE body instead of the text projection. */
  readBody?: boolean;
}) {
  const calls: ChatActionCall[] = [];
  const tools = buildChatActionToolSet({
    tools: await loadChatActionTools({ workspaceId: orgId, agentId }),
    workspaceId: orgId,
    agentId,
    conversationId: convId,
    onCall: (call) => calls.push(call),
    deps: input.deps,
  });
  const { model, prompts } = toolCallingModel(input.toolName, input.args);
  let finishedText = "";
  // Chat turns resolve the reply at the generation's end, not the tool step's.
  let resolvedRaw: string | undefined;
  const out = await createVercelModelGateway(() => model).streamText({
    workspaceId: orgId,
    agentId,
    model: "gpt-4o-mini",
    temperature: 0,
    maxTokens: 100,
    systemInstructions: "system",
    messages: [{ role: "user", content: "Where is my order A1?" }],
    tools,
    maxSteps: CHAT_ACTION_MAX_STEPS,
    holdReplyUntilEnd: true,
    resolveReply: (raw) => {
      resolvedRaw = raw;
      return null;
    },
    onFinish: async ({ text }) => {
      finishedText = text;
    },
  });
  let body = "";
  if (input.readBody) {
    body = await out.toUIMessageStreamResponse().text();
  } else {
    for await (const delta of out.textStream) body += delta;
  }
  await out.getMetrics();
  // What the model read back for its tool call (the step 2 prompt).
  const toolResult = JSON.stringify(prompts[1] ?? null);
  return {
    calls,
    body,
    finishedText,
    resolvedRaw,
    toolResult,
    steps: prompts.length,
  };
}

async function invocationRow(
  toolId: string,
  status: (typeof toolInvocation.$inferSelect)["status"],
) {
  const rows = await db
    .select()
    .from(toolInvocation)
    .where(
      and(
        eq(toolInvocation.workspaceId, orgId),
        eq(toolInvocation.toolId, toolId),
        eq(toolInvocation.status, status),
      ),
    );
  return rows;
}

beforeAll(async () => {
  await db.insert(organization).values({
    id: orgId,
    name: `i364 ${RUN}`,
    slug: `i364-${RUN}`,
    createdAt: new Date(),
  });
  await db.insert(agent).values([
    {
      id: agentId,
      workspaceId: orgId,
      name: "i364",
      slug: `i364-${RUN}`,
      status: "active",
    },
    {
      id: otherAgentId,
      workspaceId: orgId,
      name: "i364 other",
      slug: `i364-other-${RUN}`,
      status: "active",
    },
  ]);
  await db.insert(conversation).values({
    id: convId,
    workspaceId: orgId,
    agentId,
    visitorId: "vis_i364",
    channel: "widget",
  });
  const base = {
    workspaceId: orgId,
    agentId,
    inputSchema: orderSchema,
    riskLevel: "read" as const,
    requiresApproval: false,
    enabled: true,
    kind: "http_action" as const,
    config: lookupConfig,
  };
  await db.insert(agentTool).values([
    {
      ...base,
      id: toolIds.lookup,
      name: "lookup_order",
      displayName: "Look up order",
      description: "Looks up an order's status by its id",
    },
    {
      ...base,
      id: toolIds.refund,
      name: "refund_order",
      displayName: "Refund order",
      description: "Refunds an order",
      riskLevel: "mutation",
      requiresApproval: true,
      config: { ...lookupConfig, method: "POST" },
    },
    {
      ...base,
      id: toolIds.disabled,
      name: "disabled_action",
      displayName: "Disabled",
      description: "Not enabled",
      enabled: false,
    },
    {
      ...base,
      id: toolIds.mcp,
      name: "mcp_tool",
      displayName: "MCP",
      description: "An MCP tool (#45)",
      kind: "mcp",
      config: {
        kind: "mcp",
        serverUrl: "https://mcp.shop.example/rpc",
        toolName: "lookup",
        allowedHosts: ["mcp.shop.example"],
      },
    },
    {
      ...base,
      id: toolIds.otherAgent,
      agentId: otherAgentId,
      name: "other_agent_action",
      displayName: "Other agent",
      description: "Belongs to another agent",
    },
  ]);
}, 60_000);

afterAll(async () => {
  await db.delete(organization).where(eq(organization.id, orgId));
});

describe("Issue #364: chat agents call HTTP actions as tools", () => {
  it("offers only this agent's enabled HTTP actions", async () => {
    const tools = await loadChatActionTools({ workspaceId: orgId, agentId });
    expect(tools.map((t) => t.name).sort()).toEqual([
      "lookup_order",
      "refund_order",
    ]);
  });

  it("tells the model about its tools only when it has some", () => {
    const base = { baseInstructions: "x", refusalPhrase: "no", chunks: [] };
    expect(buildGroundedSystemPrompt(base)).not.toContain("provided tools");
    expect(
      buildGroundedSystemPrompt({ ...base, hasActionTools: true }),
    ).toContain("provided tools");
  });

  it("success: the action runs, the model reads its result, the call is logged on the conversation", async () => {
    const http = httpDeps(async () => ({
      status: 200,
      body: { orderId: "A1", state: "shipped" },
    }));
    const turn = await runTurn({
      toolName: "lookup_order",
      args: { orderId: "A1" },
      deps: http,
    });

    expect(turn.steps).toBe(2);
    expect(turn.body).toBe("Done.");
    expect(turn.finishedText).toContain("Done.");
    expect(turn.resolvedRaw).toContain("Done.");
    expect(http.urls).toEqual(["https://api.shop.example/orders/A1"]);
    expect(turn.toolResult).toContain("shipped");
    expect(turn.calls).toEqual([
      expect.objectContaining({
        name: "lookup_order",
        status: "executed",
        httpStatus: 200,
        invocationId: expect.any(String),
      }),
    ]);
    const rows = await invocationRow(toolIds.lookup, "executed");
    expect(
      rows.find((r) => r.id === turn.calls[0]?.invocationId),
    ).toMatchObject({ conversationId: convId, inputArgs: { orderId: "A1" } });
  });

  it("the visitor's stream carries the reply, never the tool call or its result", async () => {
    const http = httpDeps(async () => ({
      status: 200,
      body: { secretInternalField: "INTERNAL-ONLY" },
    }));
    const turn = await runTurn({
      toolName: "lookup_order",
      args: { orderId: "A2" },
      deps: http,
      readBody: true,
    });
    expect(turn.body).toContain("Done.");
    expect(turn.body).not.toContain("INTERNAL-ONLY");
    expect(turn.body).not.toContain('"type":"tool-');
    expect(turn.calls[0]?.status).toBe("executed");
  });

  it("failure: a failing request is logged as failed and reported to the model", async () => {
    const http = httpDeps(async () => {
      throw new Error("connection reset");
    });
    const turn = await runTurn({
      toolName: "lookup_order",
      args: { orderId: "A3" },
      deps: http,
    });

    expect(turn.body).toBe("Done.");
    expect(turn.calls).toEqual([
      expect.objectContaining({ name: "lookup_order", status: "failed" }),
    ]);
    expect(turn.toolResult).toContain("failed");
    expect(await invocationRow(toolIds.lookup, "failed")).toEqual([
      expect.objectContaining({
        conversationId: convId,
        inputArgs: { orderId: "A3" },
      }),
    ]);
  });

  it("permission denial: an action that needs approval does not run; it waits for a teammate", async () => {
    const http = httpDeps(async () => ({ status: 200, body: {} }));
    const turn = await runTurn({
      toolName: "refund_order",
      args: { orderId: "A4" },
      deps: http,
    });

    expect(http.urls).toEqual([]);
    expect(turn.calls).toEqual([
      expect.objectContaining({
        name: "refund_order",
        status: "pending_approval",
        invocationId: expect.any(String),
      }),
    ]);
    expect(turn.toolResult).toContain("pending_approval");
    expect(await invocationRow(toolIds.refund, "pending_approval")).toEqual([
      expect.objectContaining({
        id: turn.calls[0]?.invocationId,
        conversationId: convId,
      }),
    ]);
  });

  it("permission denial: an action disabled mid-turn is blocked, logged and reported as denied", async () => {
    const http = httpDeps(async () => ({ status: 200, body: {} }));
    const calls: ChatActionCall[] = [];
    // Offered while enabled, disabled before the model calls it.
    const tools = buildChatActionToolSet({
      tools: await loadChatActionTools({ workspaceId: orgId, agentId }),
      workspaceId: orgId,
      agentId,
      conversationId: convId,
      onCall: (call) => calls.push(call),
      deps: http,
    });
    await db
      .update(agentTool)
      .set({ enabled: false })
      .where(eq(agentTool.id, toolIds.lookup));
    try {
      const { model, prompts } = toolCallingModel("lookup_order", {
        orderId: "A5",
      });
      const out = await createVercelModelGateway(() => model).streamText({
        workspaceId: orgId,
        agentId,
        model: "gpt-4o-mini",
        temperature: 0,
        maxTokens: 100,
        systemInstructions: "system",
        messages: [{ role: "user", content: "Where is A5?" }],
        tools,
        maxSteps: CHAT_ACTION_MAX_STEPS,
      });
      let text = "";
      for await (const delta of out.textStream) text += delta;

      expect(text).toBe("Done.");
      expect(http.urls).toEqual([]);
      expect(calls).toEqual([
        expect.objectContaining({
          name: "lookup_order",
          status: "denied",
          error: "tool.not_enabled",
        }),
      ]);
      expect(JSON.stringify(prompts[1])).toContain("denied");
      expect(await invocationRow(toolIds.lookup, "blocked")).toEqual([
        expect.objectContaining({ conversationId: convId }),
      ]);
    } finally {
      await db
        .update(agentTool)
        .set({ enabled: true })
        .where(eq(agentTool.id, toolIds.lookup));
    }
  });
});
