"use client";
// WizardPreviewStep — extracted from agent-wizard.tsx (ISSUE-087 mechanical split).
import { useI18n } from "@/lib/i18n";
import type { AgentDTO } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Spinner } from "@/components/shared/ui-bits";
import { Playground } from "@/components/app/agents/playground";
import { CircleAlert } from "lucide-react";

export function WizardPreviewStep({
  creating,
  createError,
  created,
  agentName,
  greeting,
  onRetry,
}: {
  creating: boolean;
  createError: string | null;
  created: AgentDTO | null;
  agentName: string;
  greeting: string;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="text-sm font-semibold">{t("agents.crTitle")}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("agents.crSub")}</p>
      </div>
      {creating ? (
        // Action-pending state (not a route load): spinner + label in a
        // status region so SR users hear the transition (DS-11).
        <div role="status" className="flex flex-col items-center justify-center gap-3 py-14 text-center">
          <Spinner className="size-8 text-primary" />
          <p className="text-sm text-muted-foreground">{t("agents.creating")}</p>
        </div>
      ) : createError ? (
        <Alert variant="destructive" role="alert" className="flex flex-col items-center justify-center gap-2 py-6 text-center [&>svg]:size-6 [&>svg]:translate-y-0">
          <CircleAlert className="size-6" aria-hidden />
          <AlertTitle>{t("agents.createFailed")}</AlertTitle>
          <AlertDescription className="text-xs">{createError}</AlertDescription>
          <Button size="sm" variant="outline" className="mt-1" onClick={onRetry}>
            {t("common.retry")}
          </Button>
        </Alert>
      ) : created ? (
        <Playground agentId={created.id} agentName={agentName.trim()} greeting={greeting.trim()} compact />
      ) : null}
    </div>
  );
}
