/**
 * Whether a member hid the Home setup checklist, remembered per user and per
 * workspace in a cookie. The server reads it, so Home renders the checklist
 * or its "show again" row directly (no flash, no hydration mismatch). Hiding
 * is a personal preference: teammates still see their own checklist. Same
 * approach as the inbox contact panel state.
 */
const PREFIX = "home_setup_hidden";
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Cookie names allow no separators; ids are reduced to plain characters. */
const clean = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "");

export const setupHiddenCookie = (userId: string, organizationId: string) =>
  `${PREFIX}_${clean(userId)}_${clean(organizationId)}`;

/** Shown unless the member hid it. */
export const isSetupHidden = (value: string | undefined) => value === "1";

export function setupHiddenCookieString(name: string, hidden: boolean) {
  return hidden
    ? `${name}=1; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`
    : `${name}=; path=/; max-age=0; samesite=lax`;
}
