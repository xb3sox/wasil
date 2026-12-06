"use client";

import { useTranslation } from "@workspace/i18n";
import { FieldDescription, FieldLabel } from "@workspace/ui-web/field";
import { RadioGroup, RadioGroupItem } from "@workspace/ui-web/radio-group";

import { AGENT_LANGUAGES, isAgentLanguage } from "../lib/create-flow";

import type { AgentLanguage } from "../lib/create-flow";

/** The language the agent answers in (independent of the dashboard locale). */
export function LanguageField({
  idPrefix,
  value,
  onChange,
  label,
  hint,
}: {
  idPrefix: string;
  value: AgentLanguage;
  onChange: (value: AgentLanguage) => void;
  label?: string;
  hint?: string;
}) {
  const { t } = useTranslation("dashboard");
  const labelId = `${idPrefix}-language-label`;
  const hintId = `${idPrefix}-language-hint`;

  return (
    <div className="flex flex-col gap-2">
      <span id={labelId} className="text-sm font-medium">
        {label ?? t("agents.create.language.label")}
      </span>
      <RadioGroup
        aria-labelledby={labelId}
        aria-describedby={hintId}
        value={value}
        onValueChange={(next) => {
          if (isAgentLanguage(next)) onChange(next);
        }}
        className="flex flex-wrap gap-2"
      >
        {AGENT_LANGUAGES.map((language) => (
          // The wrapping label forwards clicks to the radio's hidden input
          // (Base UI generates the radio's own id, so htmlFor cannot be used);
          // aria-labelledby gives the radio its accessible name.
          <FieldLabel
            key={language}
            className="has-data-checked:border-primary has-data-checked:bg-primary/5 flex min-h-10 cursor-pointer items-center gap-2 rounded-md border px-3 py-2"
          >
            <RadioGroupItem
              value={language}
              aria-labelledby={`${idPrefix}-language-${language}-name`}
            />
            <span id={`${idPrefix}-language-${language}-name`} lang={language}>
              {t(`agents.create.language.${language}`)}
            </span>
          </FieldLabel>
        ))}
      </RadioGroup>
      <FieldDescription id={hintId}>
        {hint ?? t("agents.create.language.hint")}
      </FieldDescription>
    </div>
  );
}
