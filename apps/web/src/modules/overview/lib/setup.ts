/**
 * The "get your agent live" steps, derived from the overview's real setup
 * data. Pure, so the step rules are unit-tested.
 */

export interface SetupData {
  agentCount: number;
  agent: { id: string; name: string } | null;
  knowledgeSources: number;
  previewed: boolean;
  published: boolean;
  widgetSeenAt: string | null;
}

export type StepId = "create" | "preview" | "live";

/**
 * `done` drives the check mark; `state` picks the copy:
 * - create: todo (no agent) | needs-knowledge (agent, no sources) | done
 * - preview: todo | done (a playground conversation exists)
 * - live: todo (not published) | waiting (published, no widget visitor) | done
 */
export interface SetupStep {
  id: StepId;
  done: boolean;
  state: "todo" | "needs-knowledge" | "waiting" | "done";
}

export function setupSteps(setup: SetupData): SetupStep[] {
  const hasAgent = setup.agentCount > 0;
  const hasKnowledge = setup.knowledgeSources > 0;
  const live = setup.published && setup.widgetSeenAt !== null;
  return [
    {
      id: "create",
      done: hasAgent && hasKnowledge,
      state: !hasAgent ? "todo" : hasKnowledge ? "done" : "needs-knowledge",
    },
    {
      id: "preview",
      done: setup.previewed,
      state: setup.previewed ? "done" : "todo",
    },
    {
      id: "live",
      done: live,
      state: live ? "done" : setup.published ? "waiting" : "todo",
    },
  ];
}

/** The setup card shows until every step is done. */
export const setupComplete = (steps: readonly SetupStep[]) =>
  steps.every((step) => step.done);
