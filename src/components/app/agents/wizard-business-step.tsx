"use client";
// WizardBusinessStep — extracted from agent-wizard.tsx (ISSUE-087 mechanical
// split). Presentational; step-level errors stay in the orchestrator banner —
// aria-describedby="wz-step-error" points at it.
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { IconChip } from "@/components/shared/ui-bits";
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
  const selectedTpl = AGENT_TEMPLATES.find((x) => x.id === tplId) ?? null;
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
                    ? "border-primary bg-primary/5 text-primary ring-1 ring-primary"
                    : "bg-background text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                )}
              >
                {selected ? (
                  <Check className="size-3.5" aria-hidden />
                ) : (
                  // Tone-tinted chip — each template carries an accent tone from agent-templates.
                  <IconChip icon={tpl.icon} tone={tpl.tone} size="sm" className="size-5 rounded-md [&_svg]:size-3" />
                )}
                {tpl.tagline[lang]}
              </button>
            );
          })}
        </div>
        {/* 1-line preview of what the selected template will fill in — the rich
            descriptions live in agent-templates.ts. */}
        {selectedTpl ? (
          <p className="line-clamp-2 rounded-lg bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            {selectedTpl.description[lang]}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">{t("agents.templatesHint")}</p>
        )}
      </div>
      {/* shadcn Field grammar (ISSUE-076/D24): Field/FieldLabel own the
          label-control-hint stack. Step-level errors stay in the shared
          banner below the header (no per-field error model in the wizard
          step-validate flow), so aria-describedby wiring is verbatim. */}
      <Field>
        <FieldLabel htmlFor="wz-biz-name">
          {t("agents.bizName")} <span className="text-destructive">*</span>
        </FieldLabel>
        <Input
          id="wz-biz-name"
          value={businessName}
          onChange={(e) => setBusinessName(e.target.value)}
          placeholder={t("agents.bizNamePh")}
          aria-required="true"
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
          aria-required="true"
          aria-describedby={stepError ? "wz-step-error" : undefined}
        />
      </Field>
    </div>
  );
}
