import { tool } from "ai";

import { and, eq } from "@workspace/db";
import { agentTool } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { invokeAgentTool } from "./executor";
import { buildRuntimeArgsSchema } from "./schema-builder";

import type { ToolSet } from "ai";

/** Model tool names: provider-safe, and what `agent_tool.name` allows. */
const MODEL_TOOL_NAME_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;

/** What the model reads when an action waits for a teammate's approval. */
const PENDING_APPROVAL_NOTE =
  "This action needs a team member's approval before it runs. Tell the visitor it was submitted for review; do not claim it is done.";

/**
 * Issue #45: the agent's enabled tools as model tools for one chat turn.
 * Each call goes through `invokeAgentTool`, so argument validation,
 * secrets, safe-http and the approval gate are the same as the API's: a
 * `requiresApproval` (or mutation) tool only records a pending invocation.
 * A chat call has no requesting user (the visitor is not a member), so any
 * holder of `agent:tools` may approve it.
 */
export async function loadAgentChatTools(input: {
  workspaceId: string;
  agentId: string;
  conversationId: string;
}): Promise<ToolSet> {
  const rows = await db
    .select()
    .from(agentTool)
    .where(
      and(
        eq(agentTool.workspaceId, input.workspaceId),
        eq(agentTool.agentId, input.agentId),
        eq(agentTool.enabled, true),
      ),
    );

  const tools: ToolSet = {};
  for (const row of rows) {
    if (!MODEL_TOOL_NAME_REGEX.test(row.name)) continue;
    // One malformed stored schema skips that tool, not the whole turn.
    let inputSchema: ReturnType<typeof buildRuntimeArgsSchema>;
    try {
      inputSchema = buildRuntimeArgsSchema(row.inputSchema);
    } catch (error) {
      logger.warn(
        { error, toolId: row.id, workspaceId: input.workspaceId },
        "Chat tool skipped: invalid input schema",
      );
      continue;
    }
    tools[row.name] = tool({
      description: row.description,
      inputSchema,
      execute: async (args: Record<string, unknown>) => {
        try {
          const outcome = await invokeAgentTool({
            workspaceId: input.workspaceId,
            agentId: input.agentId,
            toolId: row.id,
            args,
            conversationId: input.conversationId,
          });
          if (!outcome.executed) {
            return {
              status: outcome.status,
              invocationId: outcome.invocation?.id ?? null,
              note: PENDING_APPROVAL_NOTE,
            };
          }
          return { status: outcome.status, result: outcome.result };
        } catch (error) {
          // The turn carries on: the model reads that the action failed.
          // Executor errors are already redacted of secret values.
          logger.warn(
            { error, toolId: row.id, workspaceId: input.workspaceId },
            "Chat tool call failed",
          );
          return {
            status: "failed" as const,
            error:
              error instanceof HttpException
                ? error.message
                : "The action could not be completed",
          };
        }
      },
    });
  }
  return tools;
}
