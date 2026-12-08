import { getRun, resumeHook, start } from "workflow/api";
import { HookConflictError } from "workflow/errors";

import { followUpToken, followUpWorkflow } from "./wdk/follow-up";

import type { FollowUpOutcome, IWorkflowEngine } from "./port";

/** Assumes the World is already set (Postgres World + in-process handler, see the test). */
export function createWdkEngine(): IWorkflowEngine {
  return {
    async startFollowUp(input) {
      try {
        const run = await start(followUpWorkflow, [input], {
          hook: { token: followUpToken(input.conversationId) },
        });
        return { runId: run.runId };
      } catch (error) {
        if (HookConflictError.is(error) && error.conflictingRunId) {
          return { runId: error.conflictingRunId };
        }
        throw error;
      }
    },
    async signal(conversationId, signal) {
      await resumeHook(followUpToken(conversationId), signal);
    },
    async result(runId) {
      return await getRun<FollowUpOutcome>(runId).returnValue;
    },
  };
}
