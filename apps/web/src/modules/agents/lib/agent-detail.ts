import * as z from "zod";

const detailSchema = z.object({
  agent: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    status: z.string(),
    currentReleaseId: z.string().nullable(),
  }),
  latestVersion: z
    .object({
      modelName: z.string(),
      temperature: z.number(),
      systemPrompt: z.string(),
      refusalPhrase: z.string(),
    })
    .nullable(),
});

export function agentDetailQuery(orgId: string, agentId: string) {
  return {
    queryKey: ["agent", orgId, agentId],
    enabled: !!orgId && !!agentId,
    queryFn: async () => {
      const response = await fetch(
        `/api/organizations/${orgId}/agents/${agentId}`,
        {
          credentials: "include",
        },
      );
      if (!response.ok) throw new Error("Failed to load agent details");
      return detailSchema.parse(await response.json());
    },
  };
}
