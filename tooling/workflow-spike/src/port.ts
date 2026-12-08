/**
 * Issue #501 spike: the one port both engines implement.
 *
 * Flow: send a message → wait `waitMs` → if no reply, send a follow-up →
 * stop early on reply or opt-out.
 */
export interface FollowUpInput {
  workspaceId: string;
  conversationId: string;
  text: string;
  followUpText: string;
  waitMs: number;
}

export type FollowUpOutcome = "replied" | "opted_out" | "followed_up";

export interface FollowUpSignal {
  kind: "reply" | "opt_out";
}

export interface IWorkflowEngine {
  /** Starts the flow. Idempotent on `conversationId`: a second call returns the same run. */
  startFollowUp(input: FollowUpInput): Promise<{ runId: string }>;
  /** Delivers an inbound reply or opt-out to the waiting run. */
  signal(conversationId: string, signal: FollowUpSignal): Promise<void>;
  /** Resolves when the run finishes. */
  result(runId: string): Promise<FollowUpOutcome>;
}

export interface OutboxEntry {
  workspaceId: string;
  conversationId: string;
  kind: "initial" | "follow_up";
  text: string;
}

/**
 * Fake channel. Lives on `globalThis` because the Workflow DevKit test build
 * bundles step code into its own module graph.
 */
export function getOutbox(): OutboxEntry[] {
  const holder = globalThis as { __spikeOutbox?: OutboxEntry[] };
  holder.__spikeOutbox ??= [];
  return holder.__spikeOutbox;
}

/** Fails the next `count` sends, to exercise step retries. */
export function failNextSends(count: number): void {
  (globalThis as { __spikeFailures?: number }).__spikeFailures = count;
}

export function fakeSend(entry: OutboxEntry): void {
  const holder = globalThis as { __spikeFailures?: number };
  if ((holder.__spikeFailures ?? 0) > 0) {
    holder.__spikeFailures = (holder.__spikeFailures ?? 0) - 1;
    throw new Error("fake channel: transient failure");
  }
  getOutbox().push(entry);
}
