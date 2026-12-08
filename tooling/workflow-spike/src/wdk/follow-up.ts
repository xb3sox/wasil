import { createHook, experimental_rateLimit, sleep } from "workflow";

import { fakeSend } from "../port";

import type {
  FollowUpInput,
  FollowUpOutcome,
  FollowUpSignal,
  OutboxEntry,
} from "../port";

/** Needs the SWC transform ("use workflow" / "use step"); plain tsx/node cannot run it. */
export async function followUpWorkflow(
  input: FollowUpInput,
): Promise<FollowUpOutcome> {
  "use workflow";

  const base = {
    workspaceId: input.workspaceId,
    conversationId: input.conversationId,
  };
  await throttledSend({ ...base, kind: "initial", text: input.text });

  // The start hook (see wdk-engine) makes the run idempotent on this token.
  using inbound = createHook<FollowUpSignal>({
    token: followUpToken(input.conversationId),
  });
  const outcome = await Promise.race([
    inbound.then((signal) => signal.kind),
    sleep(input.waitMs).then(() => "timeout" as const),
  ]);
  if (outcome === "opt_out") return "opted_out";
  if (outcome === "reply") return "replied";

  await throttledSend({ ...base, kind: "follow_up", text: input.followUpText });
  return "followed_up";
}

async function throttledSend(entry: OutboxEntry): Promise<void> {
  // Per-workspace throttle; sleeps the run until a slot is free.
  await experimental_rateLimit({
    key: `send:${entry.workspaceId}`,
    limit: 2,
    period: "1m",
    burst: 2,
  });
  await sendStep(entry);
}

async function sendStep(entry: OutboxEntry): Promise<void> {
  "use step";
  fakeSend(entry);
}

export function followUpToken(conversationId: string): string {
  return `follow-up:${conversationId}`;
}
