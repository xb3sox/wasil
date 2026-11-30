import { cookies } from "next/headers";

/** Written by SidebarProvider in `@workspace/ui-web/sidebar` on every toggle. */
const SIDEBAR_COOKIE_NAME = "sidebar_state";

/**
 * Whether the sidebar starts expanded. Read on the server and passed to
 * SidebarProvider so the first client render matches the server HTML (no
 * layout flash, no hydration mismatch). Expanded unless the cookie says
 * `false`.
 */
export const getSidebarDefaultOpen = async () => {
  const store = await cookies();
  return store.get(SIDEBAR_COOKIE_NAME)?.value !== "false";
};
