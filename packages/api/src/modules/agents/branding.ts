import type { AgentBranding } from "@workspace/db/schema";

/** A branding PATCH: like AgentBranding, but `avatarUrl: null` clears the logo. */
export type AgentBrandingPatch = Omit<AgentBranding, "avatarUrl"> & {
  avatarUrl?: string | null;
};

/** Saved branding with the patch on top; fields the patch omits are kept. */
export function mergeBranding(
  base: AgentBranding | null | undefined,
  patch: AgentBrandingPatch | undefined,
  language?: AgentBranding["language"],
): AgentBranding {
  const { avatarUrl, ...rest } = patch ?? {};
  const merged: AgentBranding = { ...base, ...rest };
  if (avatarUrl === null) delete merged.avatarUrl;
  else if (avatarUrl !== undefined) merged.avatarUrl = avatarUrl;
  if (language) merged.language = language;
  return merged;
}
