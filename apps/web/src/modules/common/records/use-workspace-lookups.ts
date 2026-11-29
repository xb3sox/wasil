"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import * as z from "zod";

import { organization } from "~/modules/organization/lib/api";

const agentsSchema = z.object({
  agents: z.array(z.object({ id: z.string(), name: z.string() })),
});

const MEMBERS_PER_PAGE = "100";

/** The workspace's agents; shares its cache entry with the agents screen. */
export function useAgents(organizationId: string) {
  const query = useQuery({
    queryKey: ["agents", organizationId],
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${organizationId}/agents`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`Failed to load agents (${res.status})`);
      return agentsSchema.parse(await res.json());
    },
  });
  const agents = useMemo(
    () => query.data?.agents.map(({ id, name }) => ({ id, name })) ?? [],
    [query.data],
  );
  return {
    agents,
    nameOf: (id: string) => agents.find((a) => a.id === id)?.name,
  };
}

/** Workspace members, for the assignee picker and "assigned to" labels. */
export function useMembers(organizationId: string) {
  const query = useQuery(
    organization.queries.members.getAll({
      id: organizationId,
      page: "1",
      perPage: MEMBERS_PER_PAGE,
    }),
  );
  const members = useMemo(
    () =>
      query.data?.data.map(({ user }) => ({
        id: user.id,
        label: user.name || user.email,
      })) ?? [],
    [query.data],
  );
  return {
    members,
    nameOf: (userId: string) => members.find((m) => m.id === userId)?.label,
  };
}
