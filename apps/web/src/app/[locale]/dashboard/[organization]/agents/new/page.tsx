import { Suspense } from "react";

import { Skeleton } from "@workspace/ui-web/skeleton";

import { getOrganization } from "~/lib/auth/server";
import { getMetadata } from "~/lib/metadata";
import { CreateAgentFlow } from "~/modules/agents/components/create-agent-flow";

export const generateMetadata = getMetadata({
  title: "dashboard:agents.create.title",
  description: "dashboard:agents.create.subtitle",
});

interface NewAgentPageProps {
  params: Promise<{ organization: string }>;
}

/**
 * Resolves the organization on the server so the flow renders the same
 * markup during SSR and hydration, whether or not the client query cache
 * already holds the organization.
 */
const Flow = async ({ params }: NewAgentPageProps) => {
  const organization = await getOrganization({
    slug: (await params).organization,
  });

  return (
    <CreateAgentFlow
      organization={
        organization ? { id: organization.id, slug: organization.slug } : null
      }
    />
  );
};

export default function NewAgentPage(props: NewAgentPageProps) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Flow {...props} />
    </Suspense>
  );
}
