"use client";

import { createContext, useContext } from "react";

import type { organization } from "../lib/api";
import type { DataTag } from "@tanstack/react-query";

type ActiveOrganization =
  ReturnType<typeof organization.queries.get>["queryKey"] extends DataTag<
    unknown,
    infer TData,
    unknown
  >
    ? TData
    : never;

const ActiveOrganizationContext = createContext<ActiveOrganization | null>(
  null,
);

export type { ActiveOrganization };

/**
 * The organization the org layout resolved on the server. Client components
 * read it through `useActiveOrganization`, so SSR and hydration render the
 * same markup even before the organization query is in the client cache.
 */
export const ActiveOrganizationProvider = ({
  organization: value,
  children,
}: {
  organization: ActiveOrganization | null;
  children: React.ReactNode;
}) => (
  <ActiveOrganizationContext value={value}>
    {children}
  </ActiveOrganizationContext>
);

export const useServerActiveOrganization = () =>
  useContext(ActiveOrganizationContext);
