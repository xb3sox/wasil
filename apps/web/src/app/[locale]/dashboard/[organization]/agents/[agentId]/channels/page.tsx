import { Suspense } from "react";

import { Skeleton } from "@workspace/ui-web/skeleton";

import { getMetadata } from "~/lib/metadata";
import { AgentChannelsTab } from "~/modules/agents/components/agent-channels-tab";
import { AgentNav } from "~/modules/agents/components/agent-nav";

export const generateMetadata = getMetadata({
  title: "common:agents",
  description: "dashboard:channels.description",
});

export default async function AgentChannelsPage({
  params,
}: {
  params: Promise<{ agentId: string }>;
}) {
  const { agentId } = await params;

  return (
    <div className="flex w-full flex-col gap-6">
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <AgentNav agentId={agentId} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <AgentChannelsTab agentId={agentId} />
      </Suspense>
    </div>
  );
}
