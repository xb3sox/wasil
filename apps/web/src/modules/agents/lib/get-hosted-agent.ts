import { cache } from "react";

import { handle } from "@workspace/api/utils";

import { api } from "~/lib/api/server";

import { hostedAgentPublicSchema } from "./hosted-page";

import type { HostedAgentPublic } from "./hosted-page";

/**
 * The public agent behind a hosted chat link, for the page's metadata,
 * share image and language. Same public endpoint the page's client reads;
 * any failure is `null` (the client shows its own not-found state).
 * Deduplicated per request.
 */
export const getHostedAgent = cache(
  async (
    workspaceSlug: string,
    agentSlug: string,
  ): Promise<HostedAgentPublic | null> => {
    try {
      const data = await handle(
        api.widget["by-workspace"][":workspaceSlug"][":agentSlug"].$get,
        { schema: hostedAgentPublicSchema, throwOnError: false },
      )({ param: { workspaceSlug, agentSlug } });
      return data?.agent ?? null;
    } catch {
      return null;
    }
  },
);
