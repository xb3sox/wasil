"use client";
// Topbar user menu — avatar trigger, identity header, sign-out. Self-contained
// (own query-client clear + store reset on logout).

import { api, errorMessage, setActiveOrgClientId } from "@/lib/api";
import { useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { Avatar } from "@/components/shared/ui-bits";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, UserCog } from "lucide-react";

export function UserMenu() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const user = useApp((s) => s.user);
  const navigate = useApp((s) => s.navigate);
  return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              {/* Avatar-only trigger (shadcn dashboard-01 user-nav pattern, the
                  ecosystem standard — Google/GitHub/Linear ship a bare avatar,
                  no chevron): the topbar reads as one row of equal size-10
                  circular controls (lang/theme/bell/avatar). Identity lives in
                  the menu header; the named aria-label keeps SR users oriented
                  and the title tooltip covers hover discovery. */}
              <button
                type="button"
                className="flex size-10 items-center justify-center rounded-full transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=open]:bg-accent"
                title={user?.name}
                /* Name inside the accessible name: SR users hear whose menu
                   it is even though no name is visible anywhere. */
                aria-label={user?.name ? `${t("a11y.userMenu")} — ${user.name}` : t("a11y.userMenu")}
              >
                {/* Shaped pending state — the "?" fallback avatar flashed during
                    the session-resolve window; a skeleton circle reads as
                    "loading" instead of a wrong identity. */}
                {user ? <Avatar name={user.name} /> : <Skeleton className="size-8 rounded-full" />}
              </button>
            </DropdownMenuTrigger>
            {/* collisionPadding keeps the 14rem menu off viewport edges on
                small screens (default 0 can touch the border). */}
            <DropdownMenuContent align="end" className="w-56" collisionPadding={8}>
              {/* Redesign (ISSUE-054, user decision): identity + account actions
                  only. Role/staff badges and the active-org row duplicated info
                  already surfaced in the sidebar org-switcher chip and
                  Settings → Members, so the menu stays minimal. */}
              <DropdownMenuLabel className="py-2">
                {/* Identity row: larger avatar mirrors the trigger and anchors
                    the menu; name/email stack to its end. */}
                <div className="flex items-center gap-2.5">
                  <Avatar name={user?.name ?? "?"} size={40} />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{user?.name}</div>
                    {/* Inline span (not a dir="ltr" block): an LTR block inside
                        the RTL menu resolves its own text-align:start to the LEFT
                        edge, so the email sat on the opposite side from the name.
                        As inline content it keeps LTR glyph order while aligning
                        to the menu's start edge like every other line here. */}
                    <div className="truncate text-xs font-normal text-muted-foreground">
                      <span dir="ltr">{user?.email}</span>
                    </div>
                  </div>
                </div>
              </DropdownMenuLabel>
              {/* Account actions only: app navigation (Help, Settings) lives in
                  the sidebar — duplicating links here desyncs the two surfaces.
                  The ONE exception (ISSUE-107): the per-user Account view — it
                  belongs to the identity, not the workspace, and the sidebar
                  has no entry for it (Settings is ADMIN-gated). */}
              <DropdownMenuItem
                onSelect={() => {
                  navigate("account");
                }}
              >
                <UserCog className="size-4" aria-hidden />
                {t("auth.accountSettings")}
              </DropdownMenuItem>
              {/* Destructive actions always sit below a separator. */}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                /* onSelect: Radix's menu-selection API — fires for pointer AND
                   keyboard, and coordinates menu-close timing. (Radix also
                   click()s items on Enter/Space, but onSelect is the intended
                   contract.) */
                onSelect={() => {
                  void api.auth
                    .logout()
                    .catch((err) => {
                      toast.error(t("common.error"), { description: errorMessage(err) });
                    })
                    .finally(() => {
                      // Always clear local state — never keep the previous
                      // account's cached data (agents, usage, …) around.
                      qc.clear();
                      qc.setQueryData(["me"], { user: null, memberships: [], activeOrgId: null });
                      setActiveOrgClientId(null);
                      useApp.getState().setUser(null);
                      useApp.getState().setActiveOrg(null, null);
                      useApp.getState().navigate("overview");
                    });
                }}
              >
                <LogOut className="size-4" aria-hidden />
                {t("auth.signOut")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
  );
}
