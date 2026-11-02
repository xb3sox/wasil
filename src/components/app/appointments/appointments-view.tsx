"use client";
// Appointments — agent-booked slot requests with review actions (Task 2-c).
// Transitions: REQUESTED → CONFIRMED/REJECTED/CANCELLED · CONFIRMED → COMPLETED/CANCELLED.

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtDate, fmtRelative } from "@/lib/format";
import type { AppointmentDTO, AppointmentStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { EmptyState, PageHeader, StatusBadge } from "@/components/shared/ui-bits";
import {
  CalendarDays, Check, CheckCheck, Ellipsis, Info, X, XCircle,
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

/** Formats a raw "HH:mm" preferred-time string safely (it is not a full date). */
function fmtPreferredTime(time: string, lang: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(time.trim());
  if (!m) return time;
  const d = new Date(2000, 0, 1, Number(m[1]), Number(m[2]));
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-SA-u-nu-latn" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function ActionIcon({ status, className }: { status: AppointmentStatus; className?: string }) {
  if (status === "CONFIRMED") return <Check className={className} />;
  if (status === "COMPLETED") return <CheckCheck className={className} />;
  if (status === "REJECTED") return <X className={className} />;
  return <XCircle className={className} />;
}

export function AppointmentsView() {
  const { t, lang } = useI18n();
  const { activeRole } = useApp();
  const canAgent = can(activeRole, "SUPPORT_AGENT");
  const qc = useQueryClient();
  const { toast } = useToast();

  const [filter, setFilter] = React.useState<"ALL" | AppointmentStatus>("ALL");

  const apptsQ = useQuery({
    queryKey: ["appointments", filter],
    queryFn: () => api.appointments.list({ status: filter === "ALL" ? undefined : filter }),
  });
  const appts = apptsQ.data ?? [];

  const updateMut = useMutation({
    mutationFn: (v: { id: string; status: AppointmentStatus }) =>
      api.appointments.update(v.id, { status: v.status }),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["appointments"] });
      const key = APPT_TOAST[v.status];
      if (key) toast({ title: t(key) });
    },
    onError: (err) =>
      toast({ title: t("common.error"), description: errorMessage(err), variant: "destructive" }),
  });

  // REJECTED/CANCELLED are terminal — one stray click must not permanently
  // decide a customer's request, so these two route through a confirm dialog.
  const [confirmTarget, setConfirmTarget] = React.useState<{ id: string; status: AppointmentStatus } | null>(null);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("biz.appointments.title")}
        subtitle={t("biz.appointments.subtitle")}
        actions={
          <Badge variant="secondary" className="tabular-nums">
            {t("biz.appointments.count", { count: appts.length })}
          </Badge>
        }
      />

      <Alert className="border-primary/30 bg-primary/5 [&>svg]:text-primary">
        <Info />
        <AlertDescription>{t("biz.appointments.info")}</AlertDescription>
      </Alert>

      {/* Status chips */}
      <div className="scroll-slim flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label={t("common.status")}>
        {(["ALL", ...APPT_STATUSES] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilter(s)}
            aria-pressed={filter === s}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              filter === s
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            {s === "ALL" ? t("biz.appointments.all") : t(`status.${s}`)}
          </button>
        ))}
      </div>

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
                  <TableHead className="w-12 text-end">{t("biz.appointments.colActions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {appts.map((a: AppointmentDTO) => {
                  const transitions = actionsFor(a.status);
                  return (
                    <TableRow key={a.id} className="hover:bg-accent/40">
                      <TableCell className="font-medium">{a.contactName || "—"}</TableCell>
                      <TableCell>
                        <span className="line-clamp-1 max-w-[240px]">{a.service}</span>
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
                      <TableCell className="hidden md:table-cell text-sm text-muted-foreground">
                        {fmtRelative(a.createdAt, lang)}
                      </TableCell>
                      <TableCell className="text-end">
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
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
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
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 dark:bg-destructive/60"
              disabled={updateMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (confirmTarget) updateMut.mutate(confirmTarget);
                setConfirmTarget(null);
              }}
            >
              {confirmTarget?.status === "REJECTED" ? t("biz.appointments.reject") : t("biz.appointments.cancelAppt")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
