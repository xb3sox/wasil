import "server-only";

// ── Per-conversation turn mutex ──
// Two concurrent inbound messages on the same thread (visitor double-send, a
// Meta retry racing a fresh message) must not interleave: each turn reads
// history and appends messages, so parallel turns reply out of order, bill
// twice and can flip each other's handling state. The whole turn body runs
// under the conversation's lock (single-process sandbox — no DB claim needed).
const turnLocks = new Map<string, Promise<void>>();

export async function acquireTurnLock(conversationId: string): Promise<() => void> {
  // Publish our gate BEFORE waiting (the next acquirer must chain onto it),
  // then wait on the previous holder's gate. (Chaining `prev.then(() => gate)`
  // and awaiting THAT would wait for our own release — a guaranteed deadlock:
  // the body never starts, so the finally that releases the lock never runs.)
  const prev = turnLocks.get(conversationId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((res) => {
    release = res;
  });
  turnLocks.set(conversationId, gate);
  let acquired = false;
  try {
    await prev.catch(() => {});
    acquired = true;
  } finally {
    // If the consumer abandoned the turn while queued (generator return()
    // during the wait), hand the lock over — otherwise the next acquirer
    // would wait on our gate forever.
    if (!acquired) release();
  }
  return () => {
    release();
    if (turnLocks.get(conversationId) === gate) turnLocks.delete(conversationId);
  };
}
