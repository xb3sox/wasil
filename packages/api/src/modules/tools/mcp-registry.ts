import * as z from "zod";

import { HttpStatusCode } from "@workspace/shared/constants";
import { generateId, HttpException } from "@workspace/shared/utils";

import { safeHttpRequest } from "../core/safe-http";
import { toolParameterSchemaZod } from "./schema-builder";
import { redactSecretValues } from "./secrets-vault";

import type { SafeHttpDeps } from "../core/safe-http";
import type {
  McpToolConfig,
  ToolParameterProperty,
  ToolParameterSchema,
} from "@workspace/db/schema";

const PARAM_KEY_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/;
const MAX_PARAMS = 20;
const MAX_DESCRIPTION_LENGTH = 500;
const MAX_PARAM_DESCRIPTION_LENGTH = 300;
const DEFAULT_MAX_STRING_LENGTH = 2000;
const MAX_STRING_LENGTH = 4000;

const jsonSchemaPropertySchema = z
  .object({
    type: z.union([z.string(), z.array(z.string())]).optional(),
    description: z.string().optional(),
    enum: z.array(z.unknown()).optional(),
    minLength: z.number().int().min(0).optional(),
    maxLength: z.number().int().min(1).optional(),
    minimum: z.number().finite().optional(),
    maximum: z.number().finite().optional(),
  })
  .loose();

const mcpServerToolSchema = z
  .object({
    name: z.string().min(1).max(128),
    title: z.string().optional(),
    description: z.string().optional(),
    inputSchema: z
      .object({
        type: z.string().optional(),
        // Each property is validated on its own in toMcpToolRegistration, so
        // one schema shape we cannot express does not reject the whole tool.
        properties: z.record(z.string(), z.unknown()).optional().default({}),
        required: z.array(z.string()).optional().default([]),
      })
      .loose()
      .optional(),
    annotations: z
      .object({ readOnlyHint: z.boolean().optional() })
      .loose()
      .optional(),
  })
  .loose();

// Entries are only checked for a name here: tools outside the allowlist are
// ignored, so their (possibly exotic) schemas must not fail the whole list.
const mcpServerToolEntrySchema = z.object({ name: z.string() }).loose();

const toolsListResponseSchema = z.object({
  jsonrpc: z.literal("2.0"),
  result: z
    .object({ tools: z.array(mcpServerToolEntrySchema).max(500) })
    .optional(),
  error: z.object({ message: z.string() }).loose().optional(),
});

export type McpServerToolEntry = z.infer<typeof mcpServerToolEntrySchema>;
export type McpServerTool = z.infer<typeof mcpServerToolSchema>;

export interface McpToolRegistration {
  name: string;
  displayName: string;
  description: string;
  riskLevel: "read" | "mutation";
  inputSchema: ToolParameterSchema;
  toolName: string;
}

/**
 * Calls the MCP `tools/list` JSON-RPC method on an allowlisted HTTPS server.
 * Uses the same SSRF-guarded transport as tool execution.
 */
export async function listMcpServerTools(
  input: {
    config: Pick<
      McpToolConfig,
      "serverUrl" | "allowedHosts" | "timeoutMs" | "maxResponseBytes"
    >;
    primarySecretValue?: string;
    secretsToRedact: string[];
  },
  deps: { safeHttpDeps?: SafeHttpDeps } = {},
): Promise<McpServerToolEntry[]> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json",
  };
  if (input.primarySecretValue) {
    if (/[\r\n\0]/.test(input.primarySecretValue)) {
      throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
        code: "tool.invalid_headers",
        message: "Primary secret contains forbidden control characters",
      });
    }
    headers.authorization = `Bearer ${input.primarySecretValue}`;
  }

  const response = await safeHttpRequest(
    {
      url: input.config.serverUrl,
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: generateId(),
        method: "tools/list",
        params: {},
      }),
      requireHttps: true,
      allowedHosts: input.config.allowedHosts,
      maxRedirects: 0,
      sameOriginOnly: true,
      timeoutMs: Math.min(
        Math.max(input.config.timeoutMs ?? 8000, 1000),
        15_000,
      ),
      maxBytes: Math.min(
        Math.max(input.config.maxResponseBytes ?? 262_144, 1024),
        1_048_576,
      ),
    },
    deps.safeHttpDeps,
  );

  const rawText = response.bodyBuffer.toString("utf8");
  if (response.status < 200 || response.status >= 300) {
    throw new HttpException(HttpStatusCode.BAD_GATEWAY, {
      code: "mcp.remote_error",
      message: `MCP server returned HTTP ${response.status}: ${redactSecretValues(rawText, input.secretsToRedact).slice(0, 300)}`,
    });
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new HttpException(HttpStatusCode.BAD_GATEWAY, {
      code: "mcp.invalid_response",
      message: "MCP server returned non-JSON payload",
    });
  }

  const rpc = toolsListResponseSchema.safeParse(parsedJson);
  if (!rpc.success) {
    throw new HttpException(HttpStatusCode.BAD_GATEWAY, {
      code: "mcp.invalid_response",
      message: "MCP server returned an invalid tools/list response",
    });
  }
  if (rpc.data.error) {
    throw new HttpException(HttpStatusCode.BAD_GATEWAY, {
      code: "mcp.remote_error",
      message: redactSecretValues(
        rpc.data.error.message,
        input.secretsToRedact,
      ).slice(0, 300),
    });
  }

  return rpc.data.result?.tools ?? [];
}

/**
 * Keeps only the tools the owner allowlisted. Every allowlisted name must be
 * offered by the server and well-formed; anything else the server exposes is
 * ignored.
 */
export function selectAllowlistedMcpTools(
  serverTools: McpServerToolEntry[],
  allowedTools: string[],
): McpServerTool[] {
  const byName = new Map(serverTools.map((tool) => [tool.name, tool]));
  const missing = allowedTools.filter((name) => !byName.has(name));
  if (missing.length > 0) {
    throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
      code: "mcp.tool_not_offered",
      message: `MCP server does not offer allowlisted tools: ${missing.join(", ")}`,
    });
  }
  return [...new Set(allowedTools)].flatMap((name) => {
    const entry = byName.get(name);
    if (!entry) {
      return [];
    }
    const parsed = mcpServerToolSchema.safeParse(entry);
    if (!parsed.success) {
      throw new HttpException(HttpStatusCode.BAD_GATEWAY, {
        code: "mcp.invalid_response",
        message: `MCP server returned an invalid definition for tool "${name.slice(0, 128)}"`,
      });
    }
    return [parsed.data];
  });
}

export function toAgentToolName(mcpToolName: string): string {
  const slug = mcpToolName
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^[^a-z0-9]+/, "")
    .slice(0, 64);
  return slug.length >= 2 ? slug : `mcp_${slug}`.slice(0, 64);
}

function toParameterProperty(
  rawValue: unknown,
  isRequired: boolean,
): ToolParameterProperty | null {
  const parsedProp = jsonSchemaPropertySchema.safeParse(rawValue);
  if (!parsedProp.success) {
    return null;
  }
  const rawProp = parsedProp.data;
  const description = rawProp.description
    ?.trim()
    .slice(0, MAX_PARAM_DESCRIPTION_LENGTH);
  const base = {
    ...(isRequired ? { required: true } : {}),
    ...(description ? { description } : {}),
  };

  if (rawProp.enum) {
    const values = rawProp.enum.filter(
      (value): value is string =>
        typeof value === "string" && value.length > 0 && value.length <= 200,
    );
    if (values.length === 0 || values.length !== rawProp.enum.length) {
      return null;
    }
    return { ...base, type: "enum", enumValues: values.slice(0, 50) };
  }

  const type = Array.isArray(rawProp.type) ? undefined : rawProp.type;
  if (type === "string") {
    const minLength =
      rawProp.minLength === undefined
        ? undefined
        : Math.min(rawProp.minLength, MAX_STRING_LENGTH);
    return {
      ...base,
      type: "string",
      ...(minLength !== undefined ? { minLength } : {}),
      maxLength: Math.min(
        Math.max(
          rawProp.maxLength ?? DEFAULT_MAX_STRING_LENGTH,
          minLength ?? 0,
        ),
        MAX_STRING_LENGTH,
      ),
    };
  }
  if (type === "number" || type === "integer") {
    return {
      ...base,
      type: "number",
      ...(rawProp.minimum !== undefined ? { min: rawProp.minimum } : {}),
      ...(rawProp.maximum !== undefined ? { max: rawProp.maximum } : {}),
    };
  }
  if (type === "boolean") {
    return { ...base, type: "boolean" };
  }
  return null;
}

/**
 * Maps an MCP tool definition to an agent tool registration. Fails closed:
 * required parameters the runtime validator cannot express are rejected, and
 * tools without a readOnlyHint are treated as mutations (approval required).
 */
export function toMcpToolRegistration(
  tool: McpServerTool,
): McpToolRegistration {
  const rawProperties = tool.inputSchema?.properties ?? {};
  const required = new Set(tool.inputSchema?.required ?? []);
  const properties: Record<string, ToolParameterProperty> = {};

  for (const [key, rawProp] of Object.entries(rawProperties)) {
    const isRequired = required.has(key);
    const prop = PARAM_KEY_REGEX.test(key)
      ? toParameterProperty(rawProp, isRequired)
      : null;
    if (!prop) {
      if (isRequired) {
        throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
          code: "mcp.unsupported_input_schema",
          message: `MCP tool "${tool.name}" has unsupported required parameter "${key}"`,
        });
      }
      continue;
    }
    properties[key] = prop;
  }

  if (Object.keys(properties).length > MAX_PARAMS) {
    throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
      code: "mcp.unsupported_input_schema",
      message: `MCP tool "${tool.name}" exposes more than ${MAX_PARAMS} parameters`,
    });
  }

  // Same rules as manually created tools (e.g. min <= max).
  const inputSchema = toolParameterSchemaZod.safeParse({ properties });
  if (!inputSchema.success) {
    throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
      code: "mcp.unsupported_input_schema",
      message: `MCP tool "${tool.name}" has an unsupported input schema`,
    });
  }

  const displayName = (tool.title?.trim() || tool.name).slice(0, 100);
  const description = (
    tool.description?.trim() || `MCP tool ${tool.name}`
  ).slice(0, MAX_DESCRIPTION_LENGTH);

  return {
    name: toAgentToolName(tool.name),
    displayName,
    description,
    riskLevel: tool.annotations?.readOnlyHint === true ? "read" : "mutation",
    inputSchema: inputSchema.data,
    toolName: tool.name,
  };
}
