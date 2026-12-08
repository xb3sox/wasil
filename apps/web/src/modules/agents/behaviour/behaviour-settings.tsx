"use client";

import { useQuery } from "@tanstack/react-query";

import { useTranslation } from "@workspace/i18n";
import { DEFAULT_TIME_ZONE } from "@workspace/shared/constants";
import { Button } from "@workspace/ui-web/button";
import { Skeleton } from "@workspace/ui-web/skeleton";

import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";
import { usePermission } from "~/modules/organization/hooks/use-permission";
import { organization } from "~/modules/organization/lib/api";

import { agentBehaviourQuery, toBusinessHoursDraft } from "./behaviour";
import { BusinessHoursEditor } from "./business-hours-editor";
import { PromptVariablesEditor } from "./prompt-variables-editor";
import { StarterPromptsEditor } from "./starter-prompts-editor";

/**
 * Starter questions, business hours and prompt variables (issue #101). Each
 * card saves on its own; editors remount on fresh data so a save resets them.
 */
export function AgentBehaviourSettings({ agentId }: { agentId: string }) {
  const { t } = useTranslation("dashboard");
  const { activeOrganization } = useActiveOrganization();
  const orgId = activeOrganization?.id ?? "";
  const permission = usePermission({ agent: ["update"] });
  const canEdit = permission.allowed;
  const query = useQuery(agentBehaviourQuery(orgId, agentId));
  // New business hours start in the workspace's zone (issue #213).
  const timeZoneQuery = useQuery({
    ...organization.queries.timeZone(orgId),
    enabled: !!orgId,
  });

  if (query.isError) {
    return (
      <div className="border-destructive/30 flex items-center justify-between gap-3 rounded-lg border p-3">
        <p className="text-destructive text-sm">
          {t("agents.behaviour.loadError")}
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void query.refetch()}
        >
          {t("agents.retry")}
        </Button>
      </div>
    );
  }
  // Wait for the role too, so editors never flash the read-only note.
  if (!query.data || timeZoneQuery.isPending || permission.isLoading) {
    return <Skeleton className="h-64 w-full" />;
  }

  const { agent, latestVersion } = query.data;
  const prompts = agent.suggestedPrompts ?? [];
  const hours = toBusinessHoursDraft(
    agent.businessHours,
    timeZoneQuery.data?.timeZone ?? DEFAULT_TIME_ZONE,
  );
  const variables = agent.promptVariables ?? null;

  return (
    <div className="flex flex-col gap-6">
      <StarterPromptsEditor
        key={JSON.stringify(prompts)}
        orgId={orgId}
        agentId={agentId}
        saved={prompts}
        canEdit={canEdit}
      />
      <BusinessHoursEditor
        key={JSON.stringify(hours)}
        orgId={orgId}
        agentId={agentId}
        saved={hours}
        canEdit={canEdit}
      />
      <PromptVariablesEditor
        key={JSON.stringify(variables)}
        orgId={orgId}
        agentId={agentId}
        saved={variables}
        instructions={latestVersion?.systemPrompt ?? ""}
        canEdit={canEdit}
      />
    </div>
  );
}
