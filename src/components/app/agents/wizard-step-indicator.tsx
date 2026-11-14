"use client";
// WizardStepIndicator — extracted from agent-wizard.tsx (ISSUE-087 mechanical split).
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { STEPS } from "./wizard-shared";
import { Check } from "lucide-react";

export function WizardStepIndicator({ step }: { step: number }) {
  const { t } = useI18n();
  return (
    <ol className="flex flex-wrap items-center gap-1.5 py-1" aria-label={t("agents.wizardTitle")}>
      {STEPS.map((key, i) => {
        const label = t(key);
        const active = i === step;
        const done = i < step;
        return (
          <li key={key} className="flex items-center gap-1.5">
            <span
              aria-current={active ? "step" : undefined}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2 py-1 text-2xs font-medium",
                active ? "bg-primary text-primary-foreground" : done ? "bg-primary/10 text-primary" : "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "flex size-4.5 items-center justify-center rounded-full border text-3xs leading-none",
                  active ? "border-primary-foreground/40" : done ? "border-primary/40" : "border-border",
                )}
              >
                {done ? <Check className="size-2.5" aria-hidden /> : i + 1}
              </span>
              <span className="hidden sm:inline">{label}</span>
            </span>
            {i < STEPS.length - 1 ? <span className="hidden h-px w-3 bg-border sm:block" aria-hidden /> : null}
          </li>
        );
      })}
    </ol>
  );
}
