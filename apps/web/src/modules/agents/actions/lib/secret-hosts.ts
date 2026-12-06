import { ApiError } from "../../lib/api-error";

/**
 * Issue #419: a vault secret is only sent to the hosts an owner bound to it
 * (#410). Client-side checks mirror the API's `validateAllowedHostsList`;
 * the API stays the source of truth.
 */

export const MAX_SECRET_HOSTS = 20;

const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const HOST_PATTERN = new RegExp(`^(?:\\*\\.)?${LABEL}(?:\\.${LABEL})*$`);

/** A bare hostname or `*.` subdomain wildcard, lowercased; null when invalid. */
export function normalizeSecretHost(raw: string): string | null {
  const host = raw.trim().toLowerCase();
  if (host.length === 0 || host.length > 253) return null;
  return HOST_PATTERN.test(host) ? host : null;
}

/** Splits a comma/space separated field into valid hosts and rejected entries. */
export function parseSecretHosts(raw: string): {
  hosts: string[];
  invalid: string[];
} {
  const hosts: string[] = [];
  const invalid: string[] = [];
  for (const entry of raw.split(/[\s,]+/).filter(Boolean)) {
    const host = normalizeSecretHost(entry);
    if (!host) invalid.push(entry);
    else if (!hosts.includes(host)) hosts.push(host);
  }
  return { hosts, invalid };
}

/** Integration secrets (`integration:*`) are managed by their integration. */
export function canEditSecretHosts(secretName: string): boolean {
  return !secretName.startsWith("integration:");
}

const DENIAL_MESSAGE = /Secret "([^"]+)" is not allowed for host "([^"]+)"/;

/**
 * `tool.secret_host_not_allowed`: the secret and host named in the API's
 * message (empty strings when it names neither), or null for other errors.
 */
export function secretHostDenial(
  error: unknown,
): { secret: string; host: string } | null {
  if (!(error instanceof ApiError)) return null;
  if (error.code !== "tool.secret_host_not_allowed") return null;
  const match = DENIAL_MESSAGE.exec(error.message);
  return { secret: match?.[1] ?? "", host: match?.[2] ?? "" };
}
