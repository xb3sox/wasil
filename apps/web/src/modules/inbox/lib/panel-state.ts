/**
 * The contact panel's open/closed state is remembered per user in a cookie,
 * so the server can render it already open or closed (no layout shift and no
 * hydration mismatch). Same approach as the sidebar state.
 */
const PREFIX = "inbox_contact_panel";
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Cookie names allow no separators; user ids are plain alphanumerics. */
export const contactPanelCookie = (userId: string) =>
  `${PREFIX}_${userId.replace(/[^A-Za-z0-9_-]/g, "")}`;

/** Open unless the user closed it. */
export const isPanelOpen = (value: string | undefined) => value !== "closed";

export function contactPanelCookieString(name: string, open: boolean) {
  return `${name}=${open ? "open" : "closed"}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
}
