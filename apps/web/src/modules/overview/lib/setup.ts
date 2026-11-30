/**
 * The "get your agent live" checklist, derived from the overview's real setup
 * data (no stored progress). Pure, so the step rules are unit-tested.
 */

export interface SetupData {
  agentCount: number;
  agent: { id: string; name: string } | null;
  /** Sources of the setup agent: ready to answer from, or still processing. */
  knowledge: { ready: number; processing: number };
  previewed: boolean;
  published: boolean;
  widgetSeenAt: string | null;
  /** A live (non-test) WhatsApp number answered by the setup agent. */
  whatsappConnected: boolean;
}

export type StepId = "create" | "knowledge" | "preview" | "live";

/**
 * `done` drives the check mark; `state` picks the copy:
 * - create: todo (no agent) | done
 * - knowledge: todo (no agent yet) | needs-knowledge (no usable source) |
 *   processing (sources still being read) | done (a ready source)
 * - preview: todo | done (a playground conversation exists)
 * - live: todo (not published) | waiting (published; no widget visitor and
 *   no WhatsApp number yet) | done
 */
export interface SetupStep {
  id: StepId;
  done: boolean;
  state: "todo" | "needs-knowledge" | "processing" | "waiting" | "done";
}

export function setupSteps(setup: SetupData): SetupStep[] {
  const hasAgent = setup.agentCount > 0;
  const hasKnowledge = setup.knowledge.ready > 0;
  const reachable = setup.widgetSeenAt !== null || setup.whatsappConnected;
  const live = setup.published && reachable;
  return [
    { id: "create", done: hasAgent, state: hasAgent ? "done" : "todo" },
    {
      id: "knowledge",
      done: hasKnowledge,
      state: !hasAgent
        ? "todo"
        : hasKnowledge
          ? "done"
          : setup.knowledge.processing > 0
            ? "processing"
            : "needs-knowledge",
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

/** The checklist shows until every step is done, then disappears. */
export const setupComplete = (steps: readonly SetupStep[]) =>
  steps.every((step) => step.done);
