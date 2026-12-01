import * as z from "zod";

const activitySchema = z.object({
  lastConversationAt: z.iso.datetime().nullable(),
});

export function widgetActivityQuery(orgId: string, agentId: string) {
  return {
    queryKey: ["widget-activity", orgId, agentId],
    enabled: !!orgId && !!agentId,
    queryFn: async () => {
      const response = await fetch(
        `/api/organizations/${orgId}/agents/${agentId}/widget-activity`,
        { credentials: "include" },
      );
      if (!response.ok)
        throw new Error(`Failed to load status (${response.status})`);
      return activitySchema.parse(await response.json());
    },
  };
}
