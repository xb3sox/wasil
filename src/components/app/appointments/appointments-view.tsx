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
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { EmptyState, PageHeader, Spinner, StatusBadge, destructiveDialogAction, ErrRetry, FilterChips } from "@/components/shared/ui-bits";
import {
  CalendarDays, Check, CheckCheck, Ellipsis, Info, MessageSquare, X, XCircle,
} from "lucide-react";

const APPT_STATUSES: AppointmentStatus[] = ["REQUESTED", "CONFIRMED", "COMPLETED", "REJECTED", "CANCELLED"];

// localStorage flag for the permanent info Alert — dismiss once, stays dismissed.
const HINT_DISMISS_KEY = "wasil.apptHintDismissed";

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

function transitionLabel(status: AppointmentStatus, t: (k: string) => string): string {
  return t(
    `biz.appointments.${
      status === "CONFIRMED"
        ? "confirm"
        : status === "REJECTED"
          ? "reject"
          : status === "COMPLETED"
            ? "complete"
            : "cancelAppt"
    }`,
  );
}

const TERMINAL: AppointmentStatus[] = ["REJECTED", "CANCELLED"];

function ActionIcon({ status, className }: { status: AppointmentStatus; className?: string }) {
  if (status === "CONFIRMED") return <Check className={className} />;
  if (status === "COMPLETED") return <CheckCheck className={className} />;
  if (status === "REJECTED") return <X className={className} />;
  return <XCircle className={className} />;
}

/** Localized slot line — shared by the desktop column, the mobile second line
 *  and the details sheet so the format can never drift between them. */
function slotText(a: AppointmentDTO, lang: string): string {
  return `${fmtDate(a.preferredDate, lang)} · ${fmtPreferredTime(a.preferredTime, lang)}`;
}

/** Shared header cells — one source for the skeleton and the data table so
 *  column labels/hiding stay in sync (was duplicated with drift). */
function ApptHeaderCells({ showActionsLabel }: { showActionsLabel: boolean }) {
  const { t } = useI18n();
  return (
    <>
      <TableHead>{t("biz.appointments.colCustomer")}</TableHead>
      <TableHead>{t("biz.appointments.colService")}</TableHead>
      <TableHead className="hidden md:table-cell">{t("biz.appointments.colSlot")}</TableHead>
      <TableHead>{t("biz.appointments.colStatus")}</TableHead>
      <TableHead className="hidden md:table-cell">{t("biz.appointments.colCreated")}</TableHead>
      <TableHead className="w-20 text-end">
        {showActionsLabel ? t("biz.appointments.colActions") : null}
      </TableHead>
    </>
  );
}

export function AppointmentsView() {
  const { t, lang, dir } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
  const navigate = useApp((s) => s.navigate);
  const canAgent = can(activeRole, "SUPPORT_AGENT");
  const qc = useQueryClient();

  const [filter, setFilter] = React.useState<"ALL" | AppointmentStatus>("ALL");
  // Row snapshot for the details sheet — like the leads sheet, deriving it from
  // the filtered list would close it mid-interaction on a filter change.
  const [sheetAppt, setSheetAppt] = React.useState<AppointmentDTO | null>(null);

  // Dismissible info hint — localStorage-backed so it stays gone across visits.
  const [hintDismissed, setHintDismissed] = React.useState(() => {
    if (typeof window === "undefined") return true;
    try {
      return window.localStorage.getItem(HINT_DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const dismissHint = () => {
    try {
      window.localStorage.setItem(HINT_DISMISS_KEY, "1");
    } catch {
      /* private mode */
    }
    setHintDismissed(true);
  };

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
      if (key) toast.success(t(key));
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

  const openConversation = (conversationId: string) => {
    navigate("inbox", { conversationId });
  };

  /** Shared transition handler (table menu + sheet actions): terminal states
   *  confirm first, the rest mutate immediately. */
  const runTransition = (appt: AppointmentDTO, status: AppointmentStatus) => {
    if (TERMINAL.includes(status)) setConfirmTarget({ id: appt.id, status });
    else updateMut.mutate({ id: appt.id, status });
  };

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

      {/* Info hint — permanent but dismissible (localStorage-backed). */}
      {!hintDismissed ? (
        <Alert variant="info" className="relative pe-11">
          <Info aria-hidden />
          <AlertDescription>{t("biz.appointments.info")}</AlertDescription>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute end-2 top-2 size-8 text-muted-foreground hover:text-foreground"
            aria-label={t("common.close")}
            onClick={dismissHint}
          >
            <X className="size-4" aria-hidden />
          </Button>
        </Alert>
      ) : null}

      {/* Status chips — shared FilterChips (ISSUE-059); value guard inside
          prevents deselect-to-empty (type="single" allows unsetting). */}
      <FilterChips
        value={filter}
        onValueChange={setFilter}
        options={(["ALL", ...APPT_STATUSES] as const).map((s) => ({
          value: s,
          label: s === "ALL" ? t("biz.appointments.all") : t(`status.${s}`),
        }))}
        label={t("common.status")}
      />

      {apptsQ.isLoading ? (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <ApptHeaderCells showActionsLabel={false} />
              </TableRow>
            </TableHeader>
            <TableBody>
              {Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell>
                    <div className="flex flex-col gap-1.5">
                      <Skeleton className="h-3.5 w-28" />
                      {/* Mobile slot second line — same shape as the data rows. */}
                      <Skeleton className="h-3 w-40 md:hidden" />
                    </div>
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
        // DS-03 rule: query-level failure renders the shared ErrRetry.
        <ErrRetry onRetry={() => apptsQ.refetch()} errorMessage={errorMessage(apptsQ.error)} />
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
        <>
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="scroll-slim overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <ApptHeaderCells showActionsLabel />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {appts.map((a: AppointmentDTO) => {
                    const transitions = actionsFor(a.status);
                    const name = a.contactName || "—";
                    return (
                      <TableRow
                        key={a.id}
                        className="cursor-pointer hover:bg-accent/50"
                        onClick={() => setSheetAppt(a)}
                      >
                        <TableCell>
                          {/* Keyboard access to the details sheet: a real button
                              (Enter/Space) with the shared focus ring; the row
                              click stays for pointer users. */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSheetAppt(a);
                            }}
                            className="flex flex-col items-start gap-0.5 rounded-md text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                            aria-label={`${t("biz.appointments.colCustomer")}: ${name}`}
                          >
                            <span className="font-medium" dir="auto">{name}</span>
                            {/* Mobile slot visibility — the slot column is hidden
                                below md, so the formatted slot rides as a second
                                line under the customer name. */}
                            <span className="text-xs text-muted-foreground tabular-nums md:hidden">
                              {slotText(a, lang)}
                            </span>
                          </button>
                        </TableCell>
                        <TableCell>
                          <span className="line-clamp-1 max-w-[240px]" dir="auto">{a.service}</span>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <span className="block text-sm tabular-nums">{slotText(a, lang)}</span>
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
                                className="size-11 text-muted-foreground hover:text-primary sm:size-9"
                                aria-label={t("biz.leads.openConversation")}
                                title={t("biz.leads.openConversation")}
                                onClick={() => openConversation(a.conversationId as string)}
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
                                    className="size-11 sm:size-9"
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
                                        onClick={() => runTransition(a, s)}
                                        disabled={updateMut.isPending}
                                        className={cn(
                                          TERMINAL.includes(s) && "text-destructive focus:text-destructive",
                                        )}
                                      >
                                        <ActionIcon status={s} />
                                        {transitionLabel(s, t)}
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
          </div>
          {/* Load-more — bare ghost button, no Pagination wrapper, no bordered
              footer (matches contacts/leads). */}
          {apptsQ.hasNextPage ? (
            <Button
              variant="ghost"
              className="min-h-11 w-full text-muted-foreground sm:min-h-9"
              disabled={apptsQ.isFetchingNextPage}
              onClick={() => apptsQ.fetchNextPage()}
            >
              {apptsQ.isFetchingNextPage ? <Spinner className="size-4" /> : null}
              {t("inbox.loadMore")}
            </Button>
          ) : null}
        </>
      )}

      {/* Details sheet — full record (service text unclamped, notes, status and
          the same transition actions). The confirm dialog for terminal actions
          renders after this Sheet so it paints above it. */}
      <Sheet open={!!sheetAppt} onOpenChange={(o) => !o && setSheetAppt(null)}>
        <SheetContent
          side={dir === "rtl" ? "left" : "right"}
          className="scroll-slim w-full overflow-y-auto sm:max-w-md"
        >
          {sheetAppt ? (
            <ApptSheetBody
              key={sheetAppt.id}
              appt={sheetAppt}
              canAgent={canAgent}
              pending={updateMut.isPending}
              onTransition={(s) => runTransition(sheetAppt, s)}
              onOpenConversation={openConversation}
            />
          ) : null}
        </SheetContent>
      </Sheet>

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

// ── details sheet body (remounts per appointment via key) ────────────────────

function ApptSheetBody({
  appt,
  canAgent,
  pending,
  onTransition,
  onOpenConversation,
}: {
  appt: AppointmentDTO;
  canAgent: boolean;
  pending: boolean;
  onTransition: (status: AppointmentStatus) => void;
  onOpenConversation: (conversationId: string) => void;
}) {
  const { t, lang } = useI18n();
  const transitions = actionsFor(appt.status);

  return (
    <div className="flex h-full flex-col">
      <SheetHeader>
        <SheetTitle className="truncate" dir="auto">{appt.contactName || "—"}</SheetTitle>
        <SheetDescription className="tabular-nums">
          {slotText(appt, lang)} · {t("biz.appointments.riyadhTz")}
        </SheetDescription>
      </SheetHeader>

      <div className="scroll-slim flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
        {/* Service — full text, never line-clamped (the table cell clamps). */}
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">{t("biz.appointments.colService")}</p>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed" dir="auto">{appt.service}</p>
        </div>

        {/* Status + same transition actions as the table menu. */}
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">{t("biz.appointments.colStatus")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={appt.status} />
            <span className="text-xs text-muted-foreground tabular-nums">
              {t("biz.appointments.colCreated")}: {fmtRelative(appt.createdAt, lang)}
            </span>
          </div>
          {canAgent && transitions.length > 0 ? (
            <div className="mt-1 flex flex-wrap gap-2">
              {transitions.map((s) => {
                const terminal = TERMINAL.includes(s);
                return (
                  <Button
                    key={s}
                    size="sm"
                    variant={terminal ? "outline" : "default"}
                    className={cn(
                      "min-h-11 sm:min-h-8",
                      terminal && "text-destructive hover:bg-destructive/10 hover:text-destructive",
                    )}
                    disabled={pending}
                    onClick={() => onTransition(s)}
                  >
                    <ActionIcon status={s} className="size-4" />
                    {transitionLabel(s, t)}
                  </Button>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* Notes — read-only record of what the customer asked for. */}
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-muted-foreground">{t("biz.leads.notes")}</p>
          {appt.notes ? (
            <p className="whitespace-pre-wrap text-sm leading-relaxed" dir="auto">{appt.notes}</p>
          ) : (
            <p className="text-sm text-muted-foreground">—</p>
          )}
        </div>
      </div>

      {appt.conversationId ? (
        <div className="border-t p-4">
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => onOpenConversation(appt.conversationId as string)}
          >
            <MessageSquare className="size-4 flip-rtl" aria-hidden />
            {t("biz.leads.openConversation")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
