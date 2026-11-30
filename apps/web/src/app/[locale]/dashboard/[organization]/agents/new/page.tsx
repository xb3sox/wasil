import { Suspense } from "react";

import { Skeleton } from "@workspace/ui-web/skeleton";

import { getMetadata } from "~/lib/metadata";
import { CreateAgentFlow } from "~/modules/agents/components/create-agent-flow";

export const generateMetadata = getMetadata({
  title: "dashboard:agents.create.title",
  description: "dashboard:agents.create.subtitle",
});

export default function NewAgentPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <CreateAgentFlow />
    </Suspense>
  );
}
