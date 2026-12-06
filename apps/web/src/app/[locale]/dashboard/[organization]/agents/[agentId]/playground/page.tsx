import { redirect } from "next/navigation";

import { pathsConfig } from "~/config/paths";

/** The Test tab moved to the agent home; keeps old links working. */
export default async function AgentPlaygroundPage({
  params,
}: {
  params: Promise<{ organization: string; agentId: string }>;
}) {
  const { organization, agentId } = await params;
  redirect(
    pathsConfig.dashboard.organization(organization).agents.detail(agentId),
  );
}
