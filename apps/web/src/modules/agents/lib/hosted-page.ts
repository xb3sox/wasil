import * as z from "zod";

import { isHexColor, textOn } from "../../../../widget/src/color";

import type { CSSProperties } from "react";

/** What the hosted chat page reads on the server: name and language only. */
export const hostedAgentPublicSchema = z.object({
  agent: z.object({
    name: z.string(),
    branding: z
      .object({ language: z.string().optional() })
      .nullable()
      .optional(),
  }),
});

export type HostedAgentPublic = z.infer<
  typeof hostedAgentPublicSchema
>["agent"];

/**
 * Where the hosted chat page must go so its language and direction follow
 * the agent's language; `null` when it already does (or the agent has no
 * supported language).
 */
export const hostedChatLocaleRedirect = ({
  locale,
  agentLanguage,
  locales,
  segments,
  search = "",
}: {
  locale: string;
  agentLanguage: string | null | undefined;
  locales: readonly string[];
  segments: readonly string[];
  search?: string;
}): string | null => {
  if (!agentLanguage || agentLanguage === locale) return null;
  if (!locales.includes(agentLanguage)) return null;
  const path = segments.map((s) => encodeURIComponent(s)).join("/");
  return `/${agentLanguage}/chat/${path}${search}`;
};

type BrandTheme = Record<
  "--primary" | "--primary-foreground" | "--ring",
  string
> &
  CSSProperties;

/**
 * The widget's theme setting (branding primary colour) as the page's
 * primary tokens, with the widget's readable foreground. Anything that is
 * not a `#rrggbb` colour keeps the app theme.
 */
export const readBrandTheme = (
  primaryColor: string | undefined,
): BrandTheme | undefined => {
  if (!isHexColor(primaryColor)) return undefined;
  return {
    "--primary": primaryColor,
    "--primary-foreground": textOn(primaryColor),
    "--ring": primaryColor,
  };
};

const ARABIC_SCRIPT = /[؀-ۿݐ-ݿࢠ-ࣿ]/;

/**
 * Words of an agent name for the share image. The image renderer joins
 * Arabic letters but orders Arabic words wrongly, so each word is its own
 * box and right-to-left names lay the boxes out reversed.
 */
export const ogNameLayout = (
  name: string,
): { words: string[]; isRtl: boolean } => ({
  words: name.trim().split(/\s+/).filter(Boolean),
  isRtl: ARABIC_SCRIPT.test(name),
});
