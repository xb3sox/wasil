const MAX_REASON_CHARS = 300;

/**
 * Failures the user can act on: a bad file, malformed Q&A, an empty document.
 * Anything that looks like infrastructure (database, storage, network,
 * credentials) is replaced, because the stored message is the raw exception.
 */
const INTERNAL_PATTERN =
  /failed query|\bparams?:|\b(select|insert|update|delete)\b.+\b(from|into|set)\b|relation ".+"|constraint|econn|enotfound|etimedout|eai_again|fetch failed|socket|\bs3\b|bucket|api[ _-]?key|openai|provider|credential|signaturedoesnotmatch|storageurl|access ?key|secret|token|password|postgres|stack|at \S+ \(/i;

export const GENERIC_FAILURE_REASON =
  "Processing failed. Try again, or delete the source and add it again.";

/**
 * The reason shown to workspace members for a failed source. Short, without
 * links, and never an internal error.
 */
export function publicFailureReason(
  message: string | null | undefined,
): string | null {
  if (!message) return null;
  const compact = message.replace(/\s+/g, " ").trim();
  if (!compact) return null;
  if (INTERNAL_PATTERN.test(compact)) return GENERIC_FAILURE_REASON;
  return compact
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[link]")
    .slice(0, MAX_REASON_CHARS);
}

/**
 * An ingestion outcome as returned to the caller: the same fields, with the
 * failure reason made safe to show.
 */
export function withPublicReason<T extends { errorMessage?: string }>(
  outcome: T,
): T {
  if (!outcome.errorMessage) return outcome;
  const errorMessage =
    publicFailureReason(outcome.errorMessage) ?? GENERIC_FAILURE_REASON;
  return { ...outcome, errorMessage };
}
