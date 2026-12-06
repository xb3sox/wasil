import { redirect } from "next/navigation";

import { pathsConfig } from "~/config/paths";

/** Channels moved to the Deploy tab; keeps old links working. */
export default async function AgentChannelsPage({
  params,
}: {
  params: Promise<{ organization: string; agentId: string }>;
}) {
  const { organization, agentId } = await params;
  redirect(
    pathsConfig.dashboard.organization(organization).agents.channels(agentId),
  );
}
