"use client";
// Sidebar navigation — grouped nav buttons + the inbox unread-escalation
// badge. Item filtering (role/platform gates) happens in AppShell before the
// items prop arrives.

import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import type { NavItem } from "./nav-config";
import { GROUP_LABEL } from "./nav-config";
import type { View } from "@/lib/store";

export function SidebarNav({
  items,
  view,
  onNavigate,
  unreadEscalations,
}: {
  items: NavItem[];
  view: View;
  onNavigate: (view: View) => void;
  unreadEscalations: number;
}) {
  const { t, lang } = useI18n();
  const groups: NavItem["group"][] = ["work", "intelligence", "business", "admin"];
  return (
      <nav className="scroll-slim flex flex-1 flex-col gap-4 overflow-y-auto px-3 pb-4" aria-label={t("a11y.mainNav")}>
        {groups.map((g) => {
          const gItems = items.filter((i) => i.group === g);
          if (!gItems.length) return null;
          return (
            <div key={g}>
              <div className="px-2 pb-1 text-2xs font-semibold tracking-wide text-muted-foreground/80">{t(GROUP_LABEL[g])}</div>
              <ul className="flex flex-col gap-0.5">
                {gItems.map((item) => {
                  const active = view === item.view || (view === "agent-detail" && item.view === "agents");
                  return (
                    <li key={item.view}>
                      <button
                        onClick={() => onNavigate(item.view)}
                        aria-current={active ? "page" : undefined}
                        title={t(item.labelKey)}
                        className={cn(
                          // h-11 on mobile (44px hit target), h-10 on desktop;
                          // focus ring matches the rest of the app's buttons.
                          "relative flex h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:h-10",
                          active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                        )}
                      >
                        {/* Start-edge accent bar — the canonical selected
                            affordance, animated with the tint (reduced-motion
                            blanket zeroes the transition for RM users). */}
                        <span
                          aria-hidden
                          className={cn(
                            "absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-primary transition-all duration-200",
                            active ? "opacity-100" : "scale-y-0 opacity-0",
                          )}
                        />
                        <item.icon className="size-4.5 shrink-0" aria-hidden />
                        <span className="truncate">{t(item.labelKey)}</span>
                        {item.view === "inbox" && unreadEscalations > 0 && (
                          <span className="ms-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-warning/10 px-1.5 text-3xs font-semibold leading-none text-warning tabular-nums">
                            {unreadEscalations > 9 ? "9+" : fmtNumber(unreadEscalations, lang)}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
  );
}
