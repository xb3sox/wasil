import * as z from "zod";

import { getTranslation } from "@workspace/i18n/server";

export const agentLanguageSchema = z.enum(["ar", "en"]);
export type AgentLanguage = z.infer<typeof agentLanguageSchema>;

export interface AgentLanguageDefaults {
  systemPrompt: string;
  refusalPhrase: string;
  suggestedPrompts: string[];
}

/**
 * Starting instructions, refusal phrase and suggested questions for a new
 * agent. The prose lives in the `dashboard` translations
 * (`agents.defaults.*`) so both languages are reviewed and parity-checked in
 * one place instead of being hard-coded here or in the UI.
 */
export async function getAgentLanguageDefaults(
  language: AgentLanguage,
): Promise<AgentLanguageDefaults> {
  const { t } = await getTranslation({ locale: language, ns: "dashboard" });
  return {
    systemPrompt: t("agents.defaults.instructions"),
    refusalPhrase: t("agents.defaults.refusalPhrase"),
    suggestedPrompts: [
      t("agents.defaults.question1"),
      t("agents.defaults.question2"),
      t("agents.defaults.question3"),
    ],
  };
}

export interface AgentLanguageFields {
  systemPrompt: string | null;
  refusalPhrase: string | null;
  suggestedPrompts: string[] | null;
}

/**
 * What changes when an agent switches language: each field that is empty or
 * still holds a default of any language (including the legacy English one)
 * moves to the target language's default. Anything the owner wrote is kept.
 */
export async function resolveLanguageSwitch(
  language: AgentLanguage,
  current: AgentLanguageFields,
  legacy: { systemPrompt: string; refusalPhrase: string },
): Promise<Partial<AgentLanguageDefaults>> {
  const all = await Promise.all(
    agentLanguageSchema.options.map(getAgentLanguageDefaults),
  );
  const target = await getAgentLanguageDefaults(language);
  const knownPrompts = new Set([
    legacy.systemPrompt,
    ...all.map((d) => d.systemPrompt),
  ]);
  const knownRefusals = new Set([
    legacy.refusalPhrase,
    ...all.map((d) => d.refusalPhrase),
  ]);
  const knownQuestionSets = new Set(
    all.map((d) => JSON.stringify(d.suggestedPrompts)),
  );

  const patch: Partial<AgentLanguageDefaults> = {};
  if (!current.systemPrompt || knownPrompts.has(current.systemPrompt)) {
    patch.systemPrompt = target.systemPrompt;
  }
  if (!current.refusalPhrase || knownRefusals.has(current.refusalPhrase)) {
    patch.refusalPhrase = target.refusalPhrase;
  }
  if (
    !current.suggestedPrompts?.length ||
    knownQuestionSets.has(JSON.stringify(current.suggestedPrompts))
  ) {
    patch.suggestedPrompts = target.suggestedPrompts;
  }
  return patch;
}
