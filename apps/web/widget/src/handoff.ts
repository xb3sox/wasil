/**
 * Who answers the visitor, from the conversation status the messages read
 * returns (packages/api escalation/handoff.ts owns the state machine):
 * `waiting` = a teammate was asked for, `human` = a teammate (or the external
 * inbox) owns the thread, `resolved` = closed. Anything else is the AI.
 */
export type Handling = "ai" | "waiting" | "human" | "resolved";

export function handlingOf(status: unknown): Handling {
  if (status === "waiting") return "waiting";
  if (status === "human_handling" || status === "escalated") return "human";
  if (status === "closed") return "resolved";
  return "ai";
}

/**
 * Orders CSAT reads against writes: a read that started before the last
 * successful rating must not put the older value back on screen.
 */
export function createWriteClock() {
  let writes = 0;
  return {
    /** Call when a read starts; pass the result to `isCurrent` when it lands. */
    readStarted: () => writes,
    isCurrent: (startedAt: number) => startedAt === writes,
    wrote: () => {
      writes += 1;
    },
  };
}
