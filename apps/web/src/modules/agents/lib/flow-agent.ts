import * as z from "zod";

/** The slice of GET /agents/:id the create flow reads. */
export const flowAgentSchema = z.object({
  agent: z.object({
    id: z.string(),
    name: z.string(),
    status: z.string(),
    currentReleaseId: z.string().nullable(),
    suggestedPrompts: z.array(z.string()).nullable(),
  }),
  latestVersion: z.object({ systemPrompt: z.string() }).nullable(),
  modelConfigured: z.boolean().optional(),
  /** "unconfigured": production without a provider, chat answers 503. */
  modelMode: z.enum(["openai", "offline", "unconfigured"]).optional(),
  /** Detected by the API from the agent's content; null when unclear. */
  language: z.enum(["ar", "en"]).nullable().optional(),
});

export type FlowAgent = z.infer<typeof flowAgentSchema>;
