import { Suspense } from "react";

import { Skeleton } from "@workspace/ui-web/skeleton";

import { getMetadata } from "~/lib/metadata";
import { HostedChatView } from "~/modules/agents/components/hosted-chat-view";

import type { Metadata } from "next";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; workspaceSlug: string; agentSlug: string }>;
}): Promise<Metadata> {
  const base = await getMetadata({
    title: "common:support",
    description: "dashboard:agents.hostedEmpty",
  })({ params });

  return {
    ...base,
    robots: {
      index: false,
      follow: false,
    },
  };
}

export default async function WorkspaceHostedAgentChatPage({
  params,
}: {
  params: Promise<{ workspaceSlug: string; agentSlug: string }>;
}) {
  const { workspaceSlug, agentSlug } = await params;

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-4xl flex-col px-4 py-6">
      <Suspense
        fallback={<Skeleton className="mx-auto h-[80svh] w-full max-w-3xl" />}
      >
        <HostedChatView slug={agentSlug} workspaceSlug={workspaceSlug} />
      </Suspense>
    </main>
  );
}
