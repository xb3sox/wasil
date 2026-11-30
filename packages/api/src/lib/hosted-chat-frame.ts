import { and, eq } from "@workspace/db";
import { agent, allowedDomain, organization } from "@workspace/db/schema";
import { createDatabase } from "@workspace/db/server";

/**
 * Allowed domains of the agent a hosted chat page renders, for its
 * `frame-ancestors`. Called from the Next.js proxy, so it imports only the
 * database (not the Hono app) and uses its own small pool: the proxy bundle
 * does not share module state with the route handlers.
 *
 * The agent is resolved exactly as the page's API calls resolve it
 * (`/api/widget/by-workspace/...` and `/api/widget/by-slug/...`): active
 * agents only, and a bare slug shared by several active agents resolves to
 * nothing. Every failure returns `[]`, which the caller turns into "only the
 * app may frame this page". Nothing is cached, so a removed domain stops
 * framing on the next request.
 */

const LOOKUP_TIMEOUT_MS = 2_000;

let pool: ReturnType<typeof createDatabase> | undefined;
const database = () => (pool ??= createDatabase(undefined, { max: 2 }));

interface HostedChatTarget {
  readonly agentSlug: string;
  readonly workspaceSlug?: string;
}

const resolveAgentId = async ({
  agentSlug,
  workspaceSlug,
}: HostedChatTarget) => {
  const db = database();
  if (workspaceSlug !== undefined) {
    const [match] = await db
      .select({ id: agent.id })
      .from(agent)
      .innerJoin(organization, eq(organization.id, agent.workspaceId))
      .where(
        and(
          eq(organization.slug, workspaceSlug),
          eq(agent.slug, agentSlug),
          eq(agent.status, "active"),
        ),
      )
      .limit(1);
    return match?.id ?? null;
  }

  const matches = await db
    .select({ id: agent.id })
    .from(agent)
    .where(and(eq(agent.slug, agentSlug), eq(agent.status, "active")))
    .limit(2);
  // Ambiguous: the page shows an error and no tenant's domains are used.
  return matches.length === 1 ? (matches[0]?.id ?? null) : null;
};

const lookup = async (target: HostedChatTarget) => {
  const agentId = await resolveAgentId(target);
  if (!agentId) return [];
  const rows = await database()
    .select({ domain: allowedDomain.domain })
    .from(allowedDomain)
    .where(eq(allowedDomain.agentId, agentId));
  return rows.map((row) => row.domain);
};

export const getHostedChatAllowedDomains = async (
  target: HostedChatTarget,
): Promise<string[]> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      lookup(target),
      new Promise<string[]>((resolve) => {
        timer = setTimeout(() => resolve([]), LOOKUP_TIMEOUT_MS);
      }),
    ]);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
};
