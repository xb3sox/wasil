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

/** Every language's defaults, plus the legacy English ones from before #84. */
export interface AgentLanguageCatalog {
  defaults: Record<AgentLanguage, AgentLanguageDefaults>;
  legacy: { systemPrompt: string; refusalPhrase: string };
}

export async function loadAgentLanguageCatalog(legacy: {
  systemPrompt: string;
  refusalPhrase: string;
}): Promise<AgentLanguageCatalog> {
  const [ar, en] = await Promise.all([
    getAgentLanguageDefaults("ar"),
    getAgentLanguageDefaults("en"),
  ]);
  return { defaults: { ar, en }, legacy };
}

const sameQuestions = (a: string[], b: string[]) =>
  a.length === b.length && a.every((q, i) => q === b[i]);

/**
 * What changes when an agent switches language: each field that is unset or
 * still holds a default of any language (including the legacy English one)
 * moves to the target language's default. Anything the owner wrote is kept,
 * including a deliberately empty list of suggested questions.
 */
export function resolveLanguageSwitch(
  catalog: AgentLanguageCatalog,
  language: AgentLanguage,
  current: AgentLanguageFields,
): Partial<AgentLanguageDefaults> {
  const all = Object.values(catalog.defaults);
  const target = catalog.defaults[language];
  const patch: Partial<AgentLanguageDefaults> = {};

  if (
    !current.systemPrompt ||
    current.systemPrompt === catalog.legacy.systemPrompt ||
    all.some((d) => d.systemPrompt === current.systemPrompt)
  ) {
    patch.systemPrompt = target.systemPrompt;
  }
  if (
    !current.refusalPhrase ||
    current.refusalPhrase === catalog.legacy.refusalPhrase ||
    all.some((d) => d.refusalPhrase === current.refusalPhrase)
  ) {
    patch.refusalPhrase = target.refusalPhrase;
  }
  const questions = current.suggestedPrompts;
  if (
    questions === null ||
    all.some((d) => sameQuestions(d.suggestedPrompts, questions))
  ) {
    patch.suggestedPrompts = target.suggestedPrompts;
  }
  return patch;
}

/**
 * The agent's language as far as its content shows it: the language whose
 * defaults it still uses, or the script of its instructions. Null when it
 * cannot tell (no migration stores a language column).
 */
export function detectAgentLanguage(
  catalog: AgentLanguageCatalog,
  current: AgentLanguageFields,
): AgentLanguage | null {
  for (const language of agentLanguageSchema.options) {
    const d = catalog.defaults[language];
    if (
      current.systemPrompt === d.systemPrompt ||
      current.refusalPhrase === d.refusalPhrase ||
      (current.suggestedPrompts &&
        sameQuestions(d.suggestedPrompts, current.suggestedPrompts))
    ) {
      return language;
    }
  }
  if (!current.systemPrompt) return null;
  return /[؀-ۿ]/.test(current.systemPrompt) ? "ar" : "en";
}
