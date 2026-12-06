import { appointments } from "~/modules/appointments/lib/api";
import { organization } from "~/modules/organization/lib/api";

import type { QueryClient } from "@tanstack/react-query";

/**
 * Refetch what depends on the workspace time zone: the setting itself and the
 * workspace's appointments (each embeds the resolved fallback zone).
 */
export const refreshAfterTimeZoneChange = (
  queryClient: QueryClient,
  organizationId: string,
) =>
  Promise.all([
    queryClient.invalidateQueries(
      organization.queries.timeZone(organizationId),
    ),
    queryClient.invalidateQueries({
      queryKey: appointments.key(organizationId),
    }),
  ]);
