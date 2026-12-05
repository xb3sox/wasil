import { describe, expect, it } from "vitest";

import {
  listMcpServerTools,
  selectAllowlistedMcpTools,
  toAgentToolName,
  toMcpToolRegistration,
} from "./mcp-registry";

import type {
  SafeHttpDeps,
  SafeHttpRequestDispatchInput,
} from "../core/safe-http";
import type { McpServerTool } from "./mcp-registry";

const CONFIG = {
  serverUrl: "https://mcp.example.com/rpc",
  allowedHosts: ["mcp.example.com"],
};

function mockServer(
  status: number,
  body: unknown,
): {
  deps: { safeHttpDeps: SafeHttpDeps };
  calls: SafeHttpRequestDispatchInput[];
} {
  const calls: SafeHttpRequestDispatchInput[] = [];
  return {
    calls,
    deps: {
      safeHttpDeps: {
        resolveDns: async () => [{ address: "93.184.216.34", family: 4 }],
        requestImpl: async (input) => {
          calls.push(input);
          return {
            status,
            headers: {},
            bodyBuffer: Buffer.from(
              typeof body === "string" ? body : JSON.stringify(body),
            ),
          };
        },
      },
    },
  };
}

const SERVER_TOOLS: McpServerTool[] = [
  {
    name: "get_order",
    title: "Get order",
    description: "Look up an order",
    inputSchema: {
      type: "object",
      properties: {
        orderId: { type: "string", description: "Order id", maxLength: 64 },
        limit: { type: "integer", minimum: 1, maximum: 10 },
        status: { type: "string", enum: ["open", "closed"] },
        verbose: { type: "boolean" },
      },
      required: ["orderId"],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "refund_order",
    description: "Refund an order",
    inputSchema: {
      type: "object",
      properties: { orderId: { type: "string" } },
      required: ["orderId"],
    },
  },
];

describe("MCP server registration", () => {
  it("lists tools over JSON-RPC with the bearer secret", async () => {
    const { deps, calls } = mockServer(200, {
      jsonrpc: "2.0",
      id: "1",
      result: { tools: SERVER_TOOLS },
    });

    const tools = await listMcpServerTools(
      { config: CONFIG, primarySecretValue: "mcp-token", secretsToRedact: [] },
      deps,
    );

    expect(tools.map((t) => t.name)).toEqual(["get_order", "refund_order"]);
    expect(calls[0]?.headers.authorization).toBe("Bearer mcp-token");
    expect(JSON.parse(calls[0]?.body ?? "{}")).toMatchObject({
      jsonrpc: "2.0",
      method: "tools/list",
    });
  });

  it("refuses servers outside the host allowlist", async () => {
    const { deps, calls } = mockServer(200, {});
    await expect(
      listMcpServerTools(
        {
          config: { ...CONFIG, allowedHosts: ["other.example.com"] },
          secretsToRedact: [],
        },
        deps,
      ),
    ).rejects.toThrow(/allowlist/);
    expect(calls).toHaveLength(0);
  });

  it("redacts secrets from remote errors and rejects bad envelopes", async () => {
    const remote = mockServer(500, "boom mcp-token");
    await expect(
      listMcpServerTools(
        {
          config: CONFIG,
          primarySecretValue: "mcp-token",
          secretsToRedact: ["mcp-token"],
        },
        remote.deps,
      ),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof Error &&
        error.message.includes("HTTP 500") &&
        !error.message.includes("mcp-token"),
    );

    const invalid = mockServer(200, { tools: [] });
    await expect(
      listMcpServerTools({ config: CONFIG, secretsToRedact: [] }, invalid.deps),
    ).rejects.toMatchObject({ status: 502 });
  });

  it("ignores malformed schemas on tools outside the allowlist", async () => {
    const { deps } = mockServer(200, {
      jsonrpc: "2.0",
      id: "1",
      result: {
        tools: [
          ...SERVER_TOOLS,
          {
            name: "exotic",
            description: { text: "not a string" },
            inputSchema: { properties: { flag: true, s: { maxLength: 0 } } },
          },
        ],
      },
    });

    const tools = await listMcpServerTools(
      { config: CONFIG, secretsToRedact: [] },
      deps,
    );

    expect(
      selectAllowlistedMcpTools(tools, ["get_order"]).map((t) => t.name),
    ).toEqual(["get_order"]);
    expect(() => selectAllowlistedMcpTools(tools, ["exotic"])).toThrow(
      /invalid definition/,
    );
  });

  it("keeps only allowlisted tools and requires each to exist", () => {
    expect(
      selectAllowlistedMcpTools(SERVER_TOOLS, ["get_order"]).map((t) => t.name),
    ).toEqual(["get_order"]);
    expect(() =>
      selectAllowlistedMcpTools(SERVER_TOOLS, ["get_order", "delete_all"]),
    ).toThrow(/delete_all/);
  });

  it("maps MCP input schemas to agent tool parameters", () => {
    const [getOrder, refund] = SERVER_TOOLS;
    if (!getOrder || !refund) throw new Error("fixtures missing");

    expect(toMcpToolRegistration(getOrder)).toEqual({
      name: "get_order",
      displayName: "Get order",
      description: "Look up an order",
      riskLevel: "read",
      toolName: "get_order",
      inputSchema: {
        properties: {
          orderId: {
            type: "string",
            required: true,
            description: "Order id",
            maxLength: 64,
          },
          limit: { type: "number", min: 1, max: 10 },
          status: { type: "enum", enumValues: ["open", "closed"] },
          verbose: { type: "boolean" },
        },
      },
    });
    expect(toMcpToolRegistration(refund).riskLevel).toBe("mutation");
  });

  it("rejects unsupported required params and skips optional ones", () => {
    const tool: McpServerTool = {
      name: "search",
      inputSchema: {
        properties: {
          filters: { type: "object" },
          query: { type: "string" },
        },
        required: [],
      },
    };
    expect(
      Object.keys(toMcpToolRegistration(tool).inputSchema.properties),
    ).toEqual(["query"]);
    expect(() =>
      toMcpToolRegistration({
        ...tool,
        inputSchema: {
          properties: tool.inputSchema?.properties ?? {},
          required: ["filters"],
        },
      }),
    ).toThrow(/filters/);
  });

  it("skips optional params with unparseable schemas", () => {
    const registration = toMcpToolRegistration({
      name: "search",
      inputSchema: {
        properties: { flag: true, query: { type: "string" } },
        required: [],
      },
    });
    expect(Object.keys(registration.inputSchema.properties)).toEqual(["query"]);
  });

  it("keeps string length bounds satisfiable", () => {
    const registration = toMcpToolRegistration({
      name: "note",
      inputSchema: {
        properties: { body: { type: "string", minLength: 3000 } },
        required: [],
      },
    });
    expect(registration.inputSchema.properties.body).toMatchObject({
      minLength: 3000,
      maxLength: 3000,
    });
  });

  it("rejects number bounds that cannot be satisfied", () => {
    expect(() =>
      toMcpToolRegistration({
        name: "range",
        inputSchema: {
          properties: { n: { type: "number", minimum: 10, maximum: 1 } },
          required: [],
        },
      }),
    ).toThrow(/unsupported input schema/);
  });

  it("derives valid agent tool names", () => {
    expect(toAgentToolName("Shop.GetOrder")).toBe("shop_getorder");
    expect(toAgentToolName("_x")).toBe("mcp_x");
  });
});
