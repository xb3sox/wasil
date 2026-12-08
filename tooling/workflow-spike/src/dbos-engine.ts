import { DBOS, DBOSClient } from "@dbos-inc/dbos-sdk";

import { fakeSend } from "./port";

import type {
  FollowUpInput,
  FollowUpOutcome,
  FollowUpSignal,
  IWorkflowEngine,
  OutboxEntry,
} from "./port";

const SEND_QUEUE = "spike_send";
const FLOW_QUEUE = "spike_flows";
const SIGNAL_TOPIC = "inbound";

/** One send = one child workflow on a queue partitioned by workspace (throttling). */
const sendWorkflow = DBOS.registerWorkflow(
  async (entry: OutboxEntry): Promise<void> => {
    await DBOS.runStep(() => Promise.resolve(fakeSend(entry)), {
      name: "fakeSend",
      retriesAllowed: true,
      intervalSeconds: 0.05,
      maxAttempts: 3,
    });
  },
  { name: "spikeSend" },
);

const enqueueSend = async (entry: OutboxEntry): Promise<void> => {
  const handle = await DBOS.startWorkflow(sendWorkflow, {
    queueName: SEND_QUEUE,
    enqueueOptions: { queuePartitionKey: entry.workspaceId },
  })(entry);
  await handle.getResult();
};

const followUpWorkflow = DBOS.registerWorkflow(
  async (input: FollowUpInput): Promise<FollowUpOutcome> => {
    const base = {
      workspaceId: input.workspaceId,
      conversationId: input.conversationId,
    };
    await enqueueSend({ ...base, kind: "initial", text: input.text });

    // Durable wait: the deadline is stored once; a restarted worker reads it back.
    const signal = await DBOS.recv<FollowUpSignal>(SIGNAL_TOPIC, {
      timeoutSeconds: input.waitMs / 1000,
      pollingIntervalMs: 50,
    });
    if (signal?.kind === "opt_out") return "opted_out";
    if (signal?.kind === "reply") return "replied";

    await enqueueSend({ ...base, kind: "follow_up", text: input.followUpText });
    return "followed_up";
  },
  { name: "spikeFollowUp" },
);

export interface DbosEngineOptions {
  systemDatabaseUrl: string;
  /** Sends allowed per workspace per `periodSec`. */
  sendsPerPeriod: number;
  periodSec: number;
}

export async function launchDbosEngine(
  options: DbosEngineOptions,
): Promise<IWorkflowEngine> {
  DBOS.setConfig({
    name: "wasil-spike",
    systemDatabaseUrl: options.systemDatabaseUrl,
    // Recovery only picks up runs of the same version. The default is a hash
    // of the registered code, so a deploy (or tsx vs Vitest) strands waiting
    // runs. Pin it; ship workflow changes with DBOS.patch().
    applicationVersion: "spike-1",
    logLevel: "error",
  });
  await DBOS.launch();
  await DBOS.registerQueue(SEND_QUEUE, {
    partitionRateLimit: {
      limitPerPeriod: options.sendsPerPeriod,
      periodSec: options.periodSec,
    },
    minPollingIntervalMs: 50,
    onConflict: "always_update",
  });
  await DBOS.registerQueue(FLOW_QUEUE, {
    minPollingIntervalMs: 50,
    onConflict: "always_update",
  });

  return {
    async startFollowUp(input) {
      const handle = await DBOS.startWorkflow(followUpWorkflow, {
        workflowID: followUpRunId(input.conversationId),
      })(input);
      return { runId: handle.workflowID };
    },
    async signal(conversationId, signal) {
      await DBOS.send(followUpRunId(conversationId), signal, SIGNAL_TOPIC);
    },
    async result(runId) {
      const outcome =
        await DBOS.retrieveWorkflow<FollowUpOutcome>(runId).getResult();
      if (!outcome) throw new Error(`run ${runId} has no result`);
      return outcome;
    },
  };
}

/**
 * API-side engine: no `DBOS.launch()` (that stays in the worker). Runs are
 * enqueued by name and executed by a launched worker on the same database.
 */
export async function createDbosClientEngine(
  systemDatabaseUrl: string,
): Promise<IWorkflowEngine & { destroy(): Promise<void> }> {
  const client = await DBOSClient.create({ systemDatabaseUrl });
  return {
    async startFollowUp(input) {
      const handle = await client.enqueue(
        {
          queueName: FLOW_QUEUE,
          workflowName: "spikeFollowUp",
          workflowID: followUpRunId(input.conversationId),
        },
        input,
      );
      return { runId: handle.workflowID };
    },
    async signal(conversationId, signal) {
      await client.send(followUpRunId(conversationId), signal, SIGNAL_TOPIC);
    },
    async result(runId) {
      const outcome = await client
        .retrieveWorkflow<FollowUpOutcome>(runId)
        .getResult();
      if (!outcome) throw new Error(`run ${runId} has no result`);
      return outcome;
    },
    destroy: () => client.destroy(),
  };
}

/** Test helper: true once the run has recorded its durable wait deadline. */
export async function isDbosRunWaiting(runId: string): Promise<boolean> {
  const steps = await DBOS.listWorkflowSteps(runId);
  return (steps ?? []).some((step) => step.name === "DBOS.sleep");
}

export async function shutdownDbosEngine(): Promise<void> {
  await DBOS.shutdown();
}

function followUpRunId(conversationId: string): string {
  return `follow-up:${conversationId}`;
}
