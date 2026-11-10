"use client";
// Appointments — agent-booked slot requests with review actions (Task 2-c).
// Transitions: REQUESTED → CONFIRMED/REJECTED/CANCELLED · CONFIRMED → COMPLETED/CANCELLED.

import * as React from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { pluralAr, useI18n } from "@/lib/i18n";
import { fmtDate, fmtNumber, fmtPreferredTime, fmtRelative } from "@/lib/format";
import type { AppointmentDTO, AppointmentStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { EmptyState, PageHeader, Spinner, StatusBadge, destructiveDialogAction } from "@/components/shared/ui-bits";
import {
  CalendarDays, Check, CheckCheck, Ellipsis, Info, MessageSquare, X, XCircle,
} from "lucide-react";

const APPT_STATUSES: AppointmentStatus[] = ["REQUESTED", "CONFIRMED", "COMPLETED", "REJECTED", "CANCELLED"];

const APPT_TOAST: Partial<Record<AppointmentStatus, string>> = {
  // REQUESTED is never a transition target (the API rejects it) — mapping it
  // to "confirmed" was unreachable dead copy.
  CONFIRMED: "biz.appointments.toastConfirmed",
  REJECTED: "biz.appointments.toastRejected",
  CANCELLED: "biz.appointments.toastCancelled",
  COMPLETED: "biz.appointments.toastCompleted",
};

/** Legal status transitions per current status (empty → no actions). */
function actionsFor(status: AppointmentStatus): AppointmentStatus[] {
  switch (status) {
    case "REQUESTED":
      return ["CONFIRMED", "REJECTED", "CANCELLED"];
    case "CONFIRMED":
      return ["COMPLETED", "CANCELLED"];
    default:
      return [];
  }
}

function ActionIcon({ status, className }: { status: AppointmentStatus; className?: string }) {
  if (status === "CONFIRMED") return <Check className={className} />;
  if (status === "COMPLETED") return <CheckCheck className={className} />;
  if (status === "REJECTED") return <X className={className} />;
  return <XCircle className={className} />;
}

export function AppointmentsView() {
  const { t, lang } = useI18n();
  const { activeRole, navigate } = useApp();
  const canAgent = can(activeRole, "SUPPORT_AGENT");
  const qc = useQueryClient();

  const [filter, setFilter] = React.useState<"ALL" | AppointmentStatus>("ALL");

  // Infinite pagination (row-count cursor) — mirrors the leads view: the
  // envelope's hasMore drives a load-more button instead of silently hiding
  // rows past the first page.
  const apptsQ = useInfiniteQuery({
    queryKey: ["appointments", filter],
    queryFn: ({ pageParam }) =>
      api.appointments.listPage({ status: filter === "ALL" ? undefined : filter, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      if (!lastPage.hasMore) return undefined;
      return allPages.reduce((n, p) => n + p.appointments.length, 0);
    },
  });
  const appts = React.useMemo(
    () => apptsQ.data?.pages.flatMap((p) => p.appointments) ?? [],
    [apptsQ.data],
  );

  const updateMut = useMutation({
    mutationFn: (v: { id: string; status: AppointmentStatus }) =>
      api.appointments.update(v.id, { status: v.status }),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["appointments"] });
      const key = APPT_TOAST[v.status];
      if (key) toast(t(key));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
    // The terminal-transition confirm dialog closes only when the mutation
    // settles — closing it on click was optimistic: a rejected request would
    // silently "succeed" (Task 2-e).
    onSettled: () => setConfirmTarget(null),
  });

  // REJECTED/CANCELLED are terminal — one stray click must not permanently
  // decide a customer's request, so these two route through a confirm dialog.
  const [confirmTarget, setConfirmTarget] = React.useState<{ id: string; status: AppointmentStatus } | null>(null);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("biz.appointments.title")}
        subtitle={t("biz.appointments.subtitle")}
        actions={
          <Badge variant="secondary" className="tabular-nums">
            {pluralAr(appts.length, {
              one: t("biz.appointments.count", { count: fmtNumber(appts.length, lang) }),
              few: t("datafix.apptCountFew", { count: fmtNumber(appts.length, lang) }),
              many: t("biz.appointments.count", { count: fmtNumber(appts.length, lang) }),
            })}
            {/* GET /api/appointments returns no total — hint that this counts loaded rows only. */}
            {apptsQ.hasNextPage ? (
              <span className="ms-1 font-normal text-muted-foreground">{t("datafix.loadedOnly")}</span>
            ) : null}
          </Badge>
        }
      />

      <Alert className="border-primary/30 bg-primary/5 [&>svg]:text-primary">
        <Info aria-hidden />
        <AlertDescription>{t("biz.appointments.info")}</AlertDescription>
      </Alert>

      {/* Status chips — shadcn ToggleGroup (single) replaces the hand-rolled
          button array; value guard prevents deselect-to-empty (type="single"
          allows unsetting). */}
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={filter}
        onValueChange={(v) => {
          if (v) setFilter(v as "ALL" | AppointmentStatus);
        }}
        className="scroll-slim w-full gap-1.5 overflow-x-auto rounded-none bg-transparent pb-1 shadow-none"
        aria-label={t("common.status")}
      >
        {(["ALL", ...APPT_STATUSES] as const).map((s) => (
          <ToggleGroupItem
            key={s}
            value={s}
            className="flex-none min-h-11 rounded-full px-3.5 text-xs font-medium first:rounded-full last:rounded-full data-[variant=outline]:border data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary sm:min-h-9"
          >
            {s === "ALL" ? t("biz.appointments.all") : t(`status.${s}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {apptsQ.isLoading ? (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("biz.appointments.colCustomer")}</TableHead>
                <TableHead>{t("biz.appointments.colService")}</TableHead>
                <TableHead className="hidden md:table-cell">{t("biz.appointments.colSlot")}</TableHead>
                <TableHead>{t("biz.appointments.colStatus")}</TableHead>
                <TableHead className="hidden md:table-cell">{t("biz.appointments.colCreated")}</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell>
                    <Skeleton className="h-3.5 w-28" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-3.5 w-36" />
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <Skeleton className="h-3.5 w-32" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <Skeleton className="h-3.5 w-16" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="size-8 rounded-md" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : apptsQ.isError ? (
        <EmptyState
          title={t("common.error")}
          description={errorMessage(apptsQ.error)}
          action={
            <Button size="sm" variant="outline" onClick={() => apptsQ.refetch()}>
              {t("common.retry")}
            </Button>
          }
        />
      ) : appts.length === 0 ? (
        filter !== "ALL" ? (
          // Filtered empty — the onboarding state would lie about why it's empty.
          <EmptyState
            icon={CalendarDays}
            title={t("biz.appointments.noMatch")}
            description={t("biz.appointments.noMatchHint")}
          />
        ) : (
          <EmptyState
            icon={CalendarDays}
            title={t("biz.appointments.empty")}
            description={t("biz.appointments.emptyHint")}
          />
        )
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="scroll-slim overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("biz.appointments.colCustomer")}</TableHead>
                  <TableHead>{t("biz.appointments.colService")}</TableHead>
                  <TableHead className="hidden md:table-cell">{t("biz.appointments.colSlot")}</TableHead>
                  <TableHead>{t("biz.appointments.colStatus")}</TableHead>
                  <TableHead className="hidden md:table-cell">{t("biz.appointments.colCreated")}</TableHead>
                  <TableHead className="w-20 text-end">{t("biz.appointments.colActions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {appts.map((a: AppointmentDTO) => {
                  const transitions = actionsFor(a.status);
                  return (
                    <TableRow key={a.id} className="hover:bg-accent/50">
                      <TableCell className="font-medium" dir="auto">{a.contactName || "—"}</TableCell>
                      <TableCell>
                        <span className="line-clamp-1 max-w-[240px]" dir="auto">{a.service}</span>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <span className="block text-sm tabular-nums">
                          {fmtDate(a.preferredDate, lang)} · {fmtPreferredTime(a.preferredTime, lang)}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {t("biz.appointments.riyadhTz")}
                        </span>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={a.status} />
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-sm text-muted-foreground tabular-nums">
                        {fmtRelative(a.createdAt, lang)}
                      </TableCell>
                      <TableCell className="text-end">
                        <div className="flex items-center justify-end gap-1">
                          {/* Jump to the source conversation — same deep-link the
                              leads sheet uses: navigate("inbox", { conversationId }). */}
                          {a.conversationId ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-9 text-muted-foreground hover:text-primary"
                              aria-label={t("biz.leads.openConversation")}
                              title={t("biz.leads.openConversation")}
                              onClick={() => navigate("inbox", { conversationId: a.conversationId as string })}
                            >
                              <MessageSquare className="size-4 flip-rtl" aria-hidden />
                            </Button>
                          ) : null}
                          {canAgent && transitions.length > 0 ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`${t("biz.appointments.viewAria")} — ${a.service}`}
                                >
                                  <Ellipsis className="size-4" aria-hidden />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44">
                                {transitions.map((s, i) => (
                                  <React.Fragment key={s}>
                                    {i === transitions.length - 1 && s !== "COMPLETED" && (
                                      <DropdownMenuSeparator />
                                    )}
                                    <DropdownMenuItem
                                      onClick={() => {
                                        if (s === "REJECTED" || s === "CANCELLED") setConfirmTarget({ id: a.id, status: s });
                                        else updateMut.mutate({ id: a.id, status: s });
                                      }}
                                      disabled={updateMut.isPending}
                                      className={cn(
                                        (s === "REJECTED" || s === "CANCELLED") &&
                                          "text-destructive focus:text-destructive",
                                      )}
                                    >
                                      <ActionIcon status={s} />
                                      {t(`biz.appointments.${
                                        s === "CONFIRMED"
                                          ? "confirm"
                                          : s === "REJECTED"
                                            ? "reject"
                                            : s === "COMPLETED"
                                              ? "complete"
                                              : "cancelAppt"
                                      }`)}
                                    </DropdownMenuItem>
                                  </React.Fragment>
                                ))}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : !a.conversationId ? (
                            <span className="text-muted-foreground">—</span>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {apptsQ.hasNextPage ? (
            <div className="flex justify-center border-t p-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => apptsQ.fetchNextPage()}
                disabled={apptsQ.isFetchingNextPage}
              >
                {apptsQ.isFetchingNextPage ? <Spinner className="size-4" /> : null}
                {t("inbox.loadMore")}
              </Button>
            </div>
          ) : null}
        </div>
      )}

      {/* Terminal-transition confirmation (reject / cancel) */}
      <AlertDialog
        open={confirmTarget !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmTarget?.status === "REJECTED" ? t("biz.appointments.reject") : t("biz.appointments.cancelAppt")}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("biz.appointments.terminalHint")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirmTarget(null)}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className={destructiveDialogAction}
              disabled={updateMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (confirmTarget) updateMut.mutate(confirmTarget);
                // No optimistic close — onSettled owns it so a failed
                // transition can't look like a silent success.
              }}
            >
              {updateMut.isPending ? <Spinner className="size-4" /> : null}
              {confirmTarget?.status === "REJECTED" ? t("biz.appointments.reject") : t("biz.appointments.cancelAppt")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
