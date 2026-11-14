"use client";
// WizardPreviewStep — extracted from agent-wizard.tsx (ISSUE-087 mechanical split).
import { useI18n } from "@/lib/i18n";
import type { AgentDTO } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Spinner, ErrRetry } from "@/components/shared/ui-bits";
import { Playground } from "@/components/app/agents/playground";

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
    // Stable min-height across the 4 states (loading / error / preview / idle)
    // so the dialog doesn't jump when the playground mounts.
    <div className="flex min-h-[300px] flex-col gap-3">
      <div>
        <h3 className="text-sm font-semibold">{t("agents.crTitle")}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("agents.crSub")}</p>
      </div>
      {creating ? (
        // Action-pending state (not a route load): spinner + label in a
        // status region so SR users hear the transition (DS-11).
        <div role="status" className="flex flex-1 flex-col items-center justify-center gap-3 py-14 text-center">
          <Spinner className="size-8 text-primary" />
          <p className="text-sm text-muted-foreground">{t("agents.creating")}</p>
        </div>
      ) : createError ? (
        // DS-03 rule: failure renders the shared ErrRetry (the old re-bent
        // destructive Alert duplicated it).
        <div className="flex flex-1 flex-col justify-center">
          <ErrRetry onRetry={onRetry} errorMessage={createError} />
        </div>
      ) : created ? (
        <Playground
          agentId={created.id}
          agentName={agentName.trim()}
          greeting={greeting.trim()}
          compact
          headerExtra={
            <Badge variant="secondary" className="text-2xs">
              {t("agents.wizLivePreview")}
            </Badge>
          }
        />
      ) : null}
    </div>
  );
}
