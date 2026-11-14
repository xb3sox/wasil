"use client";
// WizardPurposeStep — extracted from agent-wizard.tsx (ISSUE-087 mechanical split).
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { AgentPurpose } from "@/lib/types";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { PURPOSE_ICON } from "@/components/shared/ui-bits";

export function WizardPurposeStep({
  purpose,
  setPurpose,
}: {
  purpose: AgentPurpose;
  setPurpose: (p: AgentPurpose) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="text-sm font-semibold">{t("agents.purposeTitle")}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("agents.purposeSub")}</p>
      </div>
      {/* Real RadioGroup (not role="radiogroup" buttons): arrow-key
          navigation between purpose cards comes free from Radix, and
          the card pattern matches the persona selectors in step 4. */}
      <RadioGroup
        value={purpose}
        onValueChange={(v) => setPurpose(v as AgentPurpose)}
        aria-label={t("agents.purposeTitle")}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
      >
        {(["SUPPORT", "SALES", "APPOINTMENTS", "GENERAL"] as AgentPurpose[]).map((p) => {
          const Icon = PURPOSE_ICON[p];
          const selected = purpose === p;
          return (
            <Label
              key={p}
              htmlFor={`wz-purpose-${p}`}
              className={cn(
                "flex cursor-pointer flex-col items-start gap-1.5 rounded-xl border p-3 text-start transition",
                selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/40",
              )}
            >
              <span className="flex w-full items-center justify-between">
                <span className={cn("flex size-8 items-center justify-center rounded-lg", selected ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary")}>
                  <Icon className="size-4" aria-hidden />
                </span>
                <RadioGroupItem id={`wz-purpose-${p}`} value={p} />
              </span>
              <span className="text-sm font-semibold">{t(`agents.purpose${p}`)}</span>
              <span className="text-xs leading-relaxed text-muted-foreground">{t(`agents.purpose${p}Desc`)}</span>
            </Label>
          );
        })}
      </RadioGroup>
    </div>
  );
}
