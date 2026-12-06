import * as z from "zod";

const agentStatsRowSchema = z.object({
  agentId: z.string(),
  conversations: z.number(),
  aiReplies: z.number(),
  unanswered: z.number(),
  lastConversationAt: z.iso.datetime().nullable(),
});

const agentStatsSchema = z.object({
  days: z.number(),
  agents: z.array(agentStatsRowSchema),
});

export type AgentStatsRow = z.infer<typeof agentStatsRowSchema>;

/** Per-agent numbers for the Agents list (last 30 days). */
export function agentStatsQuery(orgId: string) {
  return {
    queryKey: ["agent-stats", orgId],
    queryFn: async () => {
      const response = await fetch(
        `/api/organizations/${orgId}/overview/agents`,
        { credentials: "include" },
      );
      if (!response.ok)
        throw new Error(`Failed to load agent stats (${response.status})`);
      return agentStatsSchema.parse(await response.json());
    },
  };
}
