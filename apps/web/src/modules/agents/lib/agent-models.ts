import * as z from "zod";

const modelOptionSchema = z.object({
  model: z.string(),
  creditMultiplier: z.number(),
});

/** GET /agents/models: the models the plan may pick (issue #416). */
export const agentModelsSchema = z.object({
  plan: z.string(),
  models: z.array(modelOptionSchema),
  /** Catalog models above the plan: shown, never selectable. */
  lockedModels: z.array(modelOptionSchema).optional().default([]),
  /** What answers when the stored model is off the plan or catalog. */
  defaultModel: z.string().optional(),
});

export type AgentModels = z.infer<typeof agentModelsSchema>;
export type AgentModelOption = z.infer<typeof modelOptionSchema>;

/**
 * The model that actually answers for `stored` on this plan, mirroring the
 * API: a stored model the plan offers, else the plan default. `replaced` is
 * true when a stored model was set aside.
 */
export function answeringModel(
  stored: string | null | undefined,
  { models, defaultModel }: AgentModels,
): { model: string; replaced: boolean } {
  if (stored && models.some((m) => m.model === stored)) {
    return { model: stored, replaced: false };
  }
  return {
    model: defaultModel ?? models[0]?.model ?? stored ?? "",
    replaced: !!stored,
  };
}
