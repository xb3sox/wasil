/**
 * Pure helpers for the Messenger and Instagram card (issue #107): no React,
 * no network.
 */

/** Query params the API's OAuth callback adds when it sends the owner back. */
export const META_OUTCOME_PARAMS = [
  "meta",
  "connected",
  "taken",
  "failed",
] as const;

const OUTCOME_STATUSES = ["connected", "none", "failed", "denied"] as const;
export type MetaOutcomeStatus = (typeof OUTCOME_STATUSES)[number];

export interface MetaConnectOutcome {
  status: MetaOutcomeStatus;
  connected: number;
  taken: number;
  failed: number;
}

function countOf(value: string | null): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 1000 ? n : 0;
}

function isOutcomeStatus(value: string | null): value is MetaOutcomeStatus {
  return OUTCOME_STATUSES.some((status) => status === value);
}

/** How the last Meta sign-in went, from the URL; null when there was none. */
export function metaConnectOutcomeOf(
  params: Pick<URLSearchParams, "get">,
): MetaConnectOutcome | null {
  const status = params.get("meta");
  if (!isOutcomeStatus(status)) return null;
  return {
    status,
    connected: countOf(params.get("connected")),
    taken: countOf(params.get("taken")),
    failed: countOf(params.get("failed")),
  };
}

/** The same query without the OAuth outcome, once it has been shown. */
export function withoutMetaOutcome(query: string): string {
  const next = new URLSearchParams(query);
  for (const name of META_OUTCOME_PARAMS) next.delete(name);
  return next.toString();
}

/** Public profile links of a connected Page; none for a test Page. */
export function metaPageLinks(page: {
  pageId: string;
  instagramUsername: string | null;
  sandbox: boolean;
}): { facebook: string | null; instagram: string | null } {
  if (page.sandbox) return { facebook: null, instagram: null };
  return {
    facebook: `https://www.facebook.com/${encodeURIComponent(page.pageId)}`,
    instagram: page.instagramUsername
      ? `https://www.instagram.com/${encodeURIComponent(page.instagramUsername)}/`
      : null,
  };
}
