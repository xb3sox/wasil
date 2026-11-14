"use client";
// Notification bell — Popover trigger + panel (skeleton / error / empty /
// list states). Data, polling and mark-read calls live in AppShell.

import type * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { EmptyState } from "@/components/shared/ui-bits";
import { useI18n } from "@/lib/i18n";
import { fmtNumber, fmtRelative } from "@/lib/format";
import type { NotificationDTO, NotificationType } from "@/lib/types";
import { AlertTriangle, Bell, CalendarClock, Info, UserPlus } from "lucide-react";

// Notification rows reuse the nav-item icon slot contract — token colors only
// (warning/primary/muted) so both themes stay readable.
const NOTIF_ICON: Record<NotificationType, React.ComponentType<{ className?: string }>> = {
  ESCALATION: AlertTriangle,
  LEAD: UserPlus,
  APPOINTMENT: CalendarClock,
  SYSTEM: Info,
};

const NOTIF_ICON_CLS: Record<NotificationType, string> = {
  ESCALATION: "bg-warning/10 text-warning",
  LEAD: "bg-primary/10 text-primary",
  APPOINTMENT: "bg-secondary text-secondary-foreground",
  SYSTEM: "bg-muted text-muted-foreground",
};

export function NotificationsBell({
  open,
  onOpenChange,
  notifications,
  unreadCount,
  isLoading,
  isError,
  onRetry,
  onOpenNotification,
  onMarkAllRead,
  lang,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  notifications: NotificationDTO[];
  unreadCount: number;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onOpenNotification: (n: NotificationDTO) => void;
  onMarkAllRead: () => void;
  lang: "ar" | "en";
}) {
  const { t } = useI18n();
  return (
    <>
          {/* Notification bell — unread badge sits visually in the icon's end
              corner; -end-* keeps it on the trailing side in RTL and LTR. */}
          <Popover open={open} onOpenChange={onOpenChange}>
            <PopoverTrigger asChild>
              {/* The count is folded into the accessible name — the badge is
                  aria-hidden, so SR users hear "3 unread", not just "bell". */}
              <Button
                variant="ghost"
                size="icon"
                className="relative size-10"
                aria-label={unreadCount > 0 ? t("notif.a11yBellUnread", { count: fmtNumber(unreadCount, lang) }) : t("notif.a11yBell")}
                title={unreadCount > 0 ? t("notif.a11yBellUnread", { count: fmtNumber(unreadCount, lang) }) : t("notif.a11yBell")}
              >
                <Bell className="size-4.5" aria-hidden />
                {unreadCount > 0 && (
                  <span
                    className="absolute -top-0.5 -end-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-3xs font-semibold leading-none text-destructive-foreground tabular-nums"
                    aria-hidden
                  >
                    {unreadCount > 9 ? "9+" : fmtNumber(unreadCount, lang)}
                  </span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 max-w-[calc(100dvw-1.5rem)] p-0">
              <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
                <span className="text-sm font-semibold">{t("notif.title")}</span>
                {unreadCount > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void onMarkAllRead()}
                    className="h-8 px-2 text-xs font-medium text-primary hover:text-primary"
                  >
                    {t("notif.markAllRead")}
                  </Button>
                )}
              </div>
              <div className="scroll-slim max-h-96 overflow-y-auto">
                {isLoading ? (
                  /* Shaped skeletons mirror the real row: icon chip + title
                     line + body lines — no snap when data resolves. */
                  <div className="flex flex-col gap-1 p-3" aria-hidden>
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="flex items-start gap-2.5 px-1 py-2">
                        <Skeleton className="mt-0.5 size-7 shrink-0 rounded-lg" />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <Skeleton className="h-3.5 w-3/4" />
                          <Skeleton className="h-3 w-full" />
                          <Skeleton className="h-2.5 w-1/3" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : isError ? (
                  <div className="flex items-center justify-between gap-2 px-4 py-4 text-sm text-destructive" role="alert">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <AlertTriangle className="size-4 shrink-0" aria-hidden />
                      {t("common.error")}
                    </span>
                    <Button size="sm" variant="outline" onClick={onRetry}>
                      {t("common.retry")}
                    </Button>
                  </div>
                ) : !notifications.length ? (
                  <EmptyState compact icon={Bell} title={t("notif.empty")} className="py-6" />
                ) : (
                  <ul>
                    {notifications.map((n) => {
                      const NotifIcon = NOTIF_ICON[n.type];
                      return (
                        <li key={n.id}>
                          <button
                            type="button"
                            onClick={() => void onOpenNotification(n)}
                            className={cn(
                              "flex w-full items-start gap-2.5 px-3 py-2.5 text-start transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50",
                              !n.read && "bg-muted/40",
                            )}
                          >
                            <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg", NOTIF_ICON_CLS[n.type])}>
                              <NotifIcon className="size-4" aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className={cn("block truncate text-xs text-foreground", n.read ? "font-medium" : "font-semibold")} dir="auto">
                                {n.title}
                              </span>
                              {n.body ? (
                                <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground" dir="auto">{n.body}</span>
                              ) : null}
                              <span className="mt-1 block text-2xs text-muted-foreground">{fmtRelative(n.createdAt, lang)}</span>
                            </span>
                            {!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-hidden />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </PopoverContent>
          </Popover>
    </>
  );
}
