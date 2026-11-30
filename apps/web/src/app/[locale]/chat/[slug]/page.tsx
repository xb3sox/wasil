import { headers } from "next/headers";
import { Suspense } from "react";

import { Skeleton } from "@workspace/ui-web/skeleton";

import { getMetadata } from "~/lib/metadata";
import { HOSTED_CHAT_AGENT_HEADER } from "~/lib/security";
import { HostedChatView } from "~/modules/agents/components/hosted-chat-view";

import type { Metadata } from "next";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  return getMetadata({
    title: "common:support",
    description: "dashboard:agents.hostedEmpty",
    robots: "noindex",
  })({ params });
}

export default async function HostedAgentChatPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  // Set by the proxy only (it drops any client-sent value).
  const frameAgentId =
    (await headers()).get(HOSTED_CHAT_AGENT_HEADER) ?? undefined;

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-4xl flex-col px-4 py-6">
      <Suspense
        fallback={<Skeleton className="mx-auto h-[80svh] w-full max-w-3xl" />}
      >
        <HostedChatView slug={slug} frameAgentId={frameAgentId} />
      </Suspense>
    </main>
  );
}
