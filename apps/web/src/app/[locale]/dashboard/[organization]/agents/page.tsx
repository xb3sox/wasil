import { Suspense } from "react";

import { Skeleton } from "@workspace/ui-web/skeleton";

import { getMetadata } from "~/lib/metadata";
import { AgentsView } from "~/modules/agents/components/agents-view";

export const generateMetadata = getMetadata({
  title: "common:agents",
  description: "dashboard:organization.home.description",
});

export default function AgentsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <AgentsView />
    </Suspense>
  );
}
