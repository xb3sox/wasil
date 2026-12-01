"use client";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";

const STATUSES = ["draft", "active", "paused", "archived"] as const;

function isAgentStatus(status: string): status is (typeof STATUSES)[number] {
  return (STATUSES as readonly string[]).includes(status);
}

export function AgentStatus({ status }: { status: string }) {
  const { t } = useTranslation("dashboard");

  return (
    <Badge variant={status === "active" ? "success" : "secondary"}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {isAgentStatus(status) ? t(`agents.agentStatus.${status}`) : status}
    </Badge>
  );
}
