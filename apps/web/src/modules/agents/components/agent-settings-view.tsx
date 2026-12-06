"use client";

import { useQuery } from "@tanstack/react-query";

import { useTranslation } from "@workspace/i18n";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

import { toApiError } from "../lib/api-error";
import { flowAgentSchema } from "../lib/flow-agent";
import { AgentSettingsSheet } from "./agent-settings-sheet";

/** Name, instructions and language of an existing agent. */
export function AgentSettingsView({ agentId }: { agentId: string }) {
  const { t, i18n } = useTranslation("dashboard");
  const { activeOrganization } = useActiveOrganization();
  const orgId = activeOrganization?.id ?? "";

  const query = useQuery({
    queryKey: ["agent", orgId, agentId, "settings"],
    enabled: !!orgId,
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/agents/${agentId}`, {
        credentials: "include",
      });
      if (!res.ok) throw await toApiError(res);
      return flowAgentSchema.parse(await res.json());
    },
  });
  const agent = query.data;

  if (!agent) return <Skeleton className="h-32 w-full" />;

  return (
    <Card>
      <CardHeader className="gap-3 space-y-0 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="flex flex-col gap-1">
          <CardTitle>{t("agents.settingsTab.title")}</CardTitle>
          <CardDescription>
            {t("agents.settingsTab.description")}
          </CardDescription>
        </div>
        <AgentSettingsSheet
          key={`${orgId}:${agent.agent.id}`}
          orgId={orgId}
          agent={agent}
          language={agent.language ?? (i18n.language === "ar" ? "ar" : "en")}
          onLanguageSaved={() => void query.refetch()}
        />
      </CardHeader>
    </Card>
  );
}
