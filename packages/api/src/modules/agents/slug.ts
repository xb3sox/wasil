import { randomInt } from "node:crypto";

import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

/** Matches the create schemas' explicit-slug rule. */
export const AGENT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const SUFFIX_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const SUFFIX_LENGTH = 5;
/** Room for "-" + suffix inside the 64-character slug limit. */
const MAX_BASE_LENGTH = 40;
const FALLBACK_BASE = "agent";
const MAX_ATTEMPTS = 5;

export function randomSlugSuffix(): string {
  let out = "";
  for (let i = 0; i < SUFFIX_LENGTH; i += 1) {
    out += SUFFIX_ALPHABET[randomInt(SUFFIX_ALPHABET.length)];
  }
  return out;
}

/**
 * The Latin part of a name as kebab-case ("Café Support 24" -> "cafe-support-24").
 * Arabic, emoji and other non-Latin text drop out, so the result can be empty.
 */
export function latinSlugBase(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_BASE_LENGTH)
    .replace(/-+$/g, "");
}

/** Always a valid slug: `<latin part or "agent">-<random suffix>`. */
export function buildAgentSlug(name: string, suffix: string): string {
  return `${latinSlugBase(name) || FALLBACK_BASE}-${suffix}`;
}

/** True for a unique violation on the per-workspace agent slug index. */
export function isAgentSlugConflict(error: unknown): boolean {
  for (const candidate of [
    error,
    (error as { cause?: unknown } | null)?.cause,
  ]) {
    const pgError = candidate as {
      code?: unknown;
      constraint_name?: unknown;
    } | null;
    if (pgError?.code === "23505") {
      return (
        pgError.constraint_name === undefined ||
        pgError.constraint_name === "agent_workspace_slug_idx"
      );
    }
  }
  return false;
}

export function agentSlugConflict(): HttpException {
  return new HttpException(HttpStatusCode.CONFLICT, {
    code: "agent.slug_conflict",
    message: "An agent with this slug already exists in this workspace",
  });
}

/**
 * Runs `insert` with a server-generated slug, retrying with a fresh suffix
 * when another agent in the workspace already holds it.
 */
export async function insertWithGeneratedSlug<T>(
  name: string,
  insert: (slug: string) => Promise<T>,
  nextSuffix: () => string = randomSlugSuffix,
): Promise<T> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      return await insert(buildAgentSlug(name, nextSuffix()));
    } catch (error) {
      if (!isAgentSlugConflict(error)) throw error;
    }
  }
  throw agentSlugConflict();
}

/**
 * An explicit slug is kept as given (409 when taken); without one the server
 * generates it, so any name, including Arabic-only or emoji, gets a valid slug.
 */
export async function insertAgentWithSlug<T>(
  input: { name: string; slug?: string },
  insert: (slug: string) => Promise<T>,
): Promise<T> {
  const explicit = input.slug;
  if (!explicit) return insertWithGeneratedSlug(input.name, insert);
  try {
    return await insert(explicit);
  } catch (error) {
    if (isAgentSlugConflict(error)) throw agentSlugConflict();
    throw error;
  }
}
