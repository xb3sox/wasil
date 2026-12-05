import { logger } from "@workspace/shared/logger";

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

/**
 * Branding as the public widget and hosted page get it. Without the plan
 * entitlement the badge is always shown, even if a value saved before a
 * downgrade hides it.
 */
export function publicBranding(
  saved: AgentBranding | null | undefined,
  allowHidePoweredBy: boolean,
): AgentBranding {
  const branding: AgentBranding = saved ?? {
    position: "bottom-right",
    showPoweredBy: true,
  };
  return allowHidePoweredBy ? branding : { ...branding, showPoweredBy: true };
}

/**
 * Whether the plan may hide the badge. A failed lookup must not take the
 * public widget down, so it fails closed: the badge is shown.
 */
export async function resolveAllowHidePoweredBy(
  load: () => Promise<boolean>,
): Promise<boolean> {
  try {
    return await load();
  } catch (error) {
    logger.error("Entitlement lookup failed; showing the badge", error);
    return false;
  }
}
