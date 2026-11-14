"use client";
// WizardStepIndicator — extracted from agent-wizard.tsx (ISSUE-087 mechanical split).
// COMPLETED steps are clickable buttons that navigate back (the orchestrator
// gates the target); a thin Progress track + an aria-labelled <ol> carry the
// "step X of 6" context, and a tiny counter chip replaces the hidden labels on
// mobile.
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Progress } from "@/components/ui/progress";
import { STEPS } from "./wizard-shared";
import { Check } from "lucide-react";

export function WizardStepIndicator({ step, onStepClick }: { step: number; onStepClick?: (i: number) => void }) {
  const { t, lang } = useI18n();
  const total = STEPS.length;
  const progress = ((step + 1) / total) * 100;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <ol
          className="flex flex-wrap items-center gap-1.5 py-0.5"
          aria-label={t("agents.wizStepOf", { current: fmtNumber(step + 1, lang), total: fmtNumber(total, lang) })}
        >
          {STEPS.map((key, i) => {
            const label = t(key);
            const active = i === step;
            const done = i < step;
            // Only COMPLETED steps (< current) are navigable — forward jumps
            // would skip the orchestrator's per-step validation.
            const clickable = Boolean(onStepClick) && done;
            const chip = (
              <span
                aria-current={active ? "step" : undefined}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-2 py-1 text-2xs font-medium",
                  active ? "bg-primary text-primary-foreground" : done ? "bg-primary/10 text-primary" : "text-muted-foreground",
                  clickable && "transition-colors hover:bg-primary/20",
                )}
              >
                <span
                  className={cn(
                    "flex size-4.5 items-center justify-center rounded-full border text-3xs leading-none",
                    active ? "border-primary-foreground/40" : done ? "border-primary/40" : "border-border",
                  )}
                >
                  {done ? <Check className="size-2.5" aria-hidden /> : fmtNumber(i + 1, lang)}
                </span>
                <span className="hidden sm:inline">{label}</span>
              </span>
            );
            return (
              <li key={key} className="flex items-center gap-1.5">
                {clickable ? (
                  <button
                    type="button"
                    onClick={() => onStepClick?.(i)}
                    aria-label={label}
                    className="rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    {chip}
                  </button>
                ) : (
                  chip
                )}
                {i < total - 1 ? <span className="hidden h-px w-3 bg-border sm:block" aria-hidden /> : null}
              </li>
            );
          })}
        </ol>
        {/* Mobile counter chip — digits carry the "3 / 6" position without the full labels. */}
        <span
          className="flex shrink-0 items-center rounded-full bg-muted px-2 py-0.5 text-2xs font-medium tabular-nums text-muted-foreground sm:hidden"
          aria-hidden
        >
          {fmtNumber(step + 1, lang)} / {fmtNumber(total, lang)}
        </span>
      </div>
      {/* Thin completion track — mirrors the chip row, decorative (the <ol> owns the a11y story). */}
      <Progress value={progress} className="h-1" aria-hidden />
    </div>
  );
}
