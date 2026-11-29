export interface TurnEntry {
  /** Server message id; absent on local, not yet stored copies. */
  id?: string;
  role: "user" | "assistant" | "human";
}

/**
 * The stored answer to one visitor turn, identified by the id the server
 * returned for it (`X-Visitor-Message-Id`): the first stored reply after that
 * message in the server's order. Never matches by text, so an identical
 * question from another tab cannot stand in for this one. Without an id (an
 * older server) there is no answer, and the caller offers Retry.
 */
export function findAnswer<T extends TurnEntry>(
  transcript: readonly T[],
  visitorMessageId: string | null | undefined,
): T | undefined {
  if (!visitorMessageId) return undefined;
  const at = transcript.findIndex(
    (m) => m.id === visitorMessageId && m.role === "user",
  );
  if (at === -1) return undefined;
  return transcript.slice(at + 1).find((m) => m.id && m.role !== "user");
}
