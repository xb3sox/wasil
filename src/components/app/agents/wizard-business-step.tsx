"use client";
// WizardBusinessStep — extracted from agent-wizard.tsx (ISSUE-087 mechanical
// split). Presentational; step-level errors stay in the orchestrator banner —
// aria-describedby="wz-step-error" points at it.
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AGENT_TEMPLATES } from "@/lib/agent-templates";
import { Check } from "lucide-react";

export function WizardBusinessStep({
  businessName,
  setBusinessName,
  website,
  setWebsite,
  description,
  setDescription,
  tplId,
  applyTemplate,
  stepError,
}: {
  businessName: string;
  setBusinessName: (v: string) => void;
  website: string;
  setWebsite: (v: string) => void;
  description: string;
  setDescription: (v: string) => void;
  tplId: string | null;
  applyTemplate: (id: string) => void;
  stepError: string | null;
}) {
  const { t, lang } = useI18n();
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h3 className="text-sm font-semibold">{t("agents.bizTitle")}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("agents.bizSub")}</p>
      </div>
      {/* Saudi business templates — quick realistic prefills. */}
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">{t("agents.templatesLabel")}</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("agents.templatesLabel")}>
          {AGENT_TEMPLATES.map((tpl) => {
            const selected = tplId === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyTemplate(tpl.id)}
                aria-pressed={selected}
                className={cn(
                  "flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  selected
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "bg-background text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                )}
              >
                {selected ? (
                  <Check className="size-3.5" aria-hidden />
                ) : (
                  <tpl.icon className="size-3.5" aria-hidden />
                )}
                {tpl.tagline[lang]}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">{t("agents.templatesHint")}</p>
      </div>
      {/* shadcn Field grammar (ISSUE-076/D24): Field/FieldLabel own the
          label-control-hint stack. Step-level errors stay in the shared
          banner below the body (no per-field error model in the wizard
          step-validate flow), so aria-describedby wiring is verbatim. */}
      <Field>
        <FieldLabel htmlFor="wz-biz-name">{t("agents.bizName")}</FieldLabel>
        <Input
          id="wz-biz-name"
          value={businessName}
          onChange={(e) => setBusinessName(e.target.value)}
          placeholder={t("agents.bizNamePh")}
          aria-describedby={stepError ? "wz-step-error" : undefined}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="wz-biz-site">{t("agents.bizWebsite")}</FieldLabel>
        <Input id="wz-biz-site" dir="ltr" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder={t("agents.bizWebsitePh")} />
        <FieldDescription className="text-xs">{t("agents.bizWebsiteHint")}</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="wz-biz-desc">
          {t("agents.bizDesc")} <span className="text-destructive">*</span>
        </FieldLabel>
        <Textarea
          id="wz-biz-desc"
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t("agents.bizDescPh")}
          className="scroll-slim"
          aria-describedby={stepError ? "wz-step-error" : undefined}
        />
      </Field>
    </div>
  );
}
