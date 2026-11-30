/**
 * Runs `run` with an AbortSignal that fires after `ms`; the timer is
 * cleared once `run` settles. Built on AbortController + setTimeout (not
 * AbortSignal.timeout) so every browser the widget runs in gets the
 * deadline. Shared by the widget and the hosted chat page.
 */
export async function withDeadline<T>(
  ms: number,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await run(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}
