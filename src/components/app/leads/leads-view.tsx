"use client";
// Leads — captured prospects table with details sheet + manual add (Task 2-c).

import * as React from "react";
import { useInfiniteQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import {
  api,
  downloadCsv,
  errorMessage,
} from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { pluralAr, useI18n } from "@/lib/i18n";
import { fmtDateTime, fmtNumber, fmtRelative } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import type { LeadDTO, LeadStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import { Pagination, PaginationContent, PaginationItem } from "@/components/ui/pagination";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { Avatar, destructiveDialogAction, EmptyState, PageHeader, Spinner, StatusBadge } from "@/components/shared/ui-bits";
import { CalendarClock, Download, MessageSquareText, Plus, Search, Trash2, UserPlus } from "lucide-react";

const LEAD_STATUSES: LeadStatus[] = ["NEW", "QUALIFIED", "CONTACTED", "CONVERTED", "LOST"];

function sourceLabel(lead: LeadDTO, t: (k: string) => string): string {
  switch (lead.source) {
    case "AGENT":
      return t("biz.leads.sourceAgent");
    case "MANUAL":
      return t("biz.leads.sourceManual");
    case "WIDGET":
      return t("biz.leads.sourceWidget");
    case "WHATSAPP":
    case "WHATSAPP_SIM":
      return t("biz.leads.sourceWhatsapp");
    case "CONVERSATION":
      return t("biz.leads.sourceConversation");
    default:
      return lead.source;
  }
}

// Loose client-side checks for the manual-add dialog — catching obvious typos
// only, not full RFC compliance (the server stays the source of truth).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9\s-]{8,20}$/;

export function LeadsView() {
  const { t, lang, dir } = useI18n();
  const { activeRole, navigate } = useApp();
  const canAgent = can(activeRole, "SUPPORT_AGENT");
  const qc = useQueryClient();

  const [q, setQ] = React.useState("");
  const dq = useDebounced(q, 300);
  const [statusF, setStatusF] = React.useState<"ALL" | LeadStatus>("ALL");
  // Snapshot the selected lead — deriving it from the filtered list closed the
  // sheet mid-interaction whenever a status change moved the lead out of the
  // active filter (and dropped any unsaved notes with it).
  const [sheetLead, setSheetLead] = React.useState<LeadDTO | null>(null);
  const [addOpen, setAddOpen] = React.useState(false);

  // CSV export — fetch + blob so a failed download surfaces as an error toast
  // instead of navigating the dashboard away to the JSON error body.
  const [exporting, setExporting] = React.useState(false);
  const exportCsv = () => {
    setExporting(true);
    downloadCsv("/api/leads/export", "leads.csv")
      .catch((err: unknown) =>
        toast.error(t("common.error"), { description: errorMessage(err) }),
      )
      .finally(() => setExporting(false));
  };

  const leadsQ = useInfiniteQuery({
    queryKey: ["leads", { status: statusF, q: dq }],
    queryFn: ({ pageParam }) =>
      api.leads.listPage({
        status: statusF === "ALL" ? undefined : statusF,
        q: dq || undefined,
        offset: pageParam,
      }),
    initialPageParam: 0,
    // Row-count cursor — the next offset is how many rows we already hold,
    // so a server-side page-size change cannot desync the pagination.
    getNextPageParam: (lastPage, allPages) => {
      if (!lastPage.hasMore) return undefined;
      return allPages.reduce((n, p) => n + p.leads.length, 0);
    },
    // Debounced search — show the previous rows while the new key loads
    // instead of flashing skeletons on every keystroke. A filter/search change
    // forms a new key, resetting pagination to page 1 automatically.
    placeholderData: keepPreviousData,
  });
  // Flatten loaded pages, deduping by id — refetches or overlapping pages must
  // never render the same lead twice.
  const leads = React.useMemo(() => {
    const seen = new Set<string>();
    const rows: LeadDTO[] = [];
    for (const page of leadsQ.data?.pages ?? []) {
      for (const l of page.leads) {
        if (!seen.has(l.id)) {
          seen.add(l.id);
          rows.push(l);
        }
      }
    }
    return rows;
  }, [leadsQ.data]);

  const statusMut = useMutation({
    mutationFn: (v: { id: string; status: LeadStatus }) => api.leads.update(v.id, { status: v.status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast(t("biz.leads.statusUpdated"));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  // Row-level delete — the API route exists but no UI surfaced it (Task 2-e).
  const [deleteTarget, setDeleteTarget] = React.useState<LeadDTO | null>(null);
  const deleteMut = useMutation({
    mutationFn: (lead: LeadDTO) => api.leads.remove(lead.id),
    onSuccess: (_d, lead) => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      // Drop the details sheet if it was showing the deleted lead.
      setSheetLead((cur) => (cur?.id === lead.id ? null : cur));
      toast(t("datafix.leadDeleted"));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
    // Close the confirm dialog only when the mutation settles — a failed
    // delete must not look like a silent success.
    onSettled: () => setDeleteTarget(null),
  });

  const openConversation = (conversationId: string) => {
    navigate("inbox", { conversationId });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("biz.leads.title")}
        subtitle={t("biz.leads.subtitle")}
        actions={
          <>
            <Badge variant="secondary" className="tabular-nums">
              {pluralAr(leads.length, {
                one: t("biz.leads.count", { count: fmtNumber(leads.length, lang) }),
                few: t("biz.leads.countFew", { count: fmtNumber(leads.length, lang) }),
                many: t("biz.leads.count", { count: fmtNumber(leads.length, lang) }),
              })}
              {/* GET /api/leads returns no total — hint that this counts loaded rows only. */}
              {leadsQ.hasNextPage ? (
                <span className="ms-1 font-normal text-muted-foreground">{t("datafix.loadedOnly")}</span>
              ) : null}
            </Badge>
            {/* 44px hit area on mobile, toolbar height on desktop. */}
            <Button
              size="sm"
              variant="outline"
              className="min-h-11 px-3.5 sm:min-h-8"
              onClick={exportCsv}
              disabled={exporting || leads.length === 0}
              title={t("exports.exportHint")}
            >
              {exporting ? <Spinner className="size-4" /> : <Download className="size-4" aria-hidden />}
              {t("exports.exportCsv")}
            </Button>
            {canAgent && (
              <Button size="sm" onClick={() => setAddOpen(true)}>
                <Plus aria-hidden />
                {t("biz.leads.addManual")}
              </Button>
            )}
          </>
        }
      />

      {/* Filters */}
      <div className="flex flex-col gap-3">
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("biz.leads.searchPh")}
            className="ps-9"
            aria-label={t("biz.leads.searchPh")}
          />
        </div>
        <div className="scroll-slim flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label={t("common.status")}>
          {(["ALL", ...LEAD_STATUSES] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusF(s)}
              aria-pressed={statusF === s}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                statusF === s
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-accent-foreground",
              )}
            >
              {s === "ALL" ? t("common.all") : t(`status.${s}`)}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {leadsQ.isLoading ? (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[26%]">{t("biz.leads.colName")}</TableHead>
                <TableHead className="hidden lg:table-cell">{t("biz.leads.colInterest")}</TableHead>
                <TableHead className="w-[170px]">{t("biz.leads.colStatus")}</TableHead>
                <TableHead className="hidden md:table-cell">{t("biz.leads.colSource")}</TableHead>
                <TableHead className="hidden lg:table-cell">{t("biz.leads.colAssignee")}</TableHead>
                <TableHead className="hidden md:table-cell">{t("biz.leads.colCreated")}</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <Skeleton className="size-9 rounded-full" />
                      <div className="flex flex-col gap-1.5">
                        <Skeleton className="h-3.5 w-28" />
                        <Skeleton className="h-3 w-20" />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <Skeleton className="h-3.5 w-40" />
                  </TableCell>
                  <TableCell>
                    <Skeleton className="h-8 w-[140px]" />
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <Skeleton className="h-3.5 w-20" />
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
      ) : leadsQ.isError ? (
        <EmptyState
          title={t("common.error")}
          description={errorMessage(leadsQ.error)}
          action={
            <Button size="sm" variant="outline" onClick={() => leadsQ.refetch()}>
              {t("common.retry")}
            </Button>
          }
        />
      ) : leads.length === 0 ? (
        statusF !== "ALL" || dq ? (
          // Filtered/searched empty — the "get started" state with the add CTA
          // would lie about why the list is empty.
          <EmptyState title={t("biz.leads.noMatch")} description={t("biz.leads.noMatchHint")} />
        ) : (
          <EmptyState
            title={t("biz.leads.empty")}
            description={t("biz.leads.emptyHint")}
            action={
              canAgent ? (
                <Button size="sm" variant="outline" onClick={() => setAddOpen(true)}>
                  <UserPlus aria-hidden />
                  {t("biz.leads.addManual")}
                </Button>
              ) : undefined
            }
          />
        )
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border bg-card">
          <div className="scroll-slim overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[26%]">{t("biz.leads.colName")}</TableHead>
                  <TableHead className="hidden lg:table-cell">{t("biz.leads.colInterest")}</TableHead>
                  <TableHead className="w-[170px]">{t("biz.leads.colStatus")}</TableHead>
                  <TableHead className="hidden md:table-cell">{t("biz.leads.colSource")}</TableHead>
                  <TableHead className="hidden lg:table-cell">{t("biz.leads.colAssignee")}</TableHead>
                  <TableHead className="hidden md:table-cell">{t("biz.leads.colCreated")}</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {leads.map((lead) => (
                  <TableRow
                    key={lead.id}
                    className="cursor-pointer hover:bg-accent/50"
                    onClick={() => setSheetLead(lead)}
                  >
                    <TableCell>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSheetLead(lead);
                        }}
                        className="flex items-center gap-2.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-card rounded-md"
                        aria-label={`${t("biz.leads.viewAria")}: ${lead.name}`}
                      >
                        <Avatar name={lead.name} />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold" dir="auto">{lead.name}</span>
                          {lead.phone ? (
                            <span className="block truncate text-xs text-muted-foreground" dir="ltr">
                              {lead.phone}
                            </span>
                          ) : (
                            <span className="block text-xs text-muted-foreground">—</span>
                          )}
                        </span>
                      </button>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <span className="line-clamp-2 max-w-[220px] text-sm text-muted-foreground">
                        {lead.interest || "—"}
                      </span>
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      {canAgent ? (
                        <Select
                          value={lead.status}
                          onValueChange={(v) => statusMut.mutate({ id: lead.id, status: v as LeadStatus })}
                          disabled={statusMut.isPending}
                        >
                          <SelectTrigger
                            size="sm"
                            className="w-[140px]"
                            aria-label={`${t("biz.leads.colStatus")}: ${lead.name}`}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {LEAD_STATUSES.map((s) => (
                              <SelectItem key={s} value={s}>
                                {t(`status.${s}`)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <StatusBadge status={lead.status} />
                      )}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <Badge variant="outline">{sourceLabel(lead, t)}</Badge>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell text-sm text-muted-foreground">
                      {lead.assignedUserName ?? "—"}
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-sm text-muted-foreground tabular-nums">
                      {fmtRelative(lead.createdAt, lang)}
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()} className="text-end">
                      {canAgent ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-9 text-muted-foreground hover:text-destructive"
                          aria-label={`${t("datafix.leadDeleteTitle")} — ${lead.name}`}
                          disabled={deleteMut.isPending}
                          onClick={() => setDeleteTarget(lead)}
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </Button>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
        {leadsQ.hasNextPage ? (
          <Pagination>
            <PaginationContent>
              <PaginationItem>
                <Button
                  variant="ghost"
                  className="w-full min-w-56 text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                  disabled={leadsQ.isFetchingNextPage}
                  onClick={() => leadsQ.fetchNextPage()}
                >
                  {leadsQ.isFetchingNextPage ? <Spinner className="size-4" /> : null}
                  {t("inbox.loadMore")}
                </Button>
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        ) : null}
        </>
      )}

      {/* Details sheet */}
      <Sheet open={!!sheetLead} onOpenChange={(o) => !o && setSheetLead(null)}>
        <SheetContent
          side={dir === "rtl" ? "left" : "right"}
          className="scroll-slim w-full overflow-y-auto sm:max-w-sm"
        >
          {sheetLead && <LeadSheetBody key={sheetLead.id} lead={sheetLead} onOpenConversation={openConversation} />}
        </SheetContent>
      </Sheet>

      {/* Row delete confirm — stays open while pending (closed onSettled). */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("datafix.leadDeleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("datafix.leadDeleteDesc", { name: deleteTarget?.name ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className={destructiveDialogAction}
              disabled={deleteMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deleteTarget) deleteMut.mutate(deleteTarget);
              }}
            >
              {deleteMut.isPending ? <Spinner className="size-4" /> : null}
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Manual add dialog */}
      <AddLeadDialog open={addOpen} onOpenChange={setAddOpen} />
    </div>
  );
}

// ── sheet body (remounts per lead via key) ────────────────────────────────────

function LeadSheetBody({
  lead,
  onOpenConversation,
}: {
  lead: LeadDTO;
  onOpenConversation: (conversationId: string) => void;
}) {
  const { t, lang } = useI18n();
  const { activeRole } = useApp();
  const canAgent = can(activeRole, "SUPPORT_AGENT");
  const qc = useQueryClient();

  const [notes, setNotes] = React.useState(lead.notes ?? "");
  // Local status mirror: the sheet lead is a snapshot (so filter changes can't
  // close the sheet mid-edit), so the Select must track the picked value here
  // instead of waiting for the list refetch.
  const [status, setStatus] = React.useState<LeadStatus>(lead.status);

  // Contact-info editing — the backend PATCH accepts name/phone/email/interest;
  // the sheet previously exposed only status + notes, leaving the rest
  // API-only. Baseline dirty-tracking mirrors the notes editor below.
  const [info, setInfo] = React.useState({
    name: lead.name,
    phone: lead.phone ?? "",
    email: lead.email ?? "",
    interest: lead.interest ?? "",
  });
  const [infoErrors, setInfoErrors] = React.useState<{ phone?: string; email?: string }>({});
  const infoDirty =
    info.name !== lead.name ||
    info.phone !== (lead.phone ?? "") ||
    info.email !== (lead.email ?? "") ||
    info.interest !== (lead.interest ?? "");

  const infoMut = useMutation({
    mutationFn: () =>
      api.leads.update(lead.id, {
        name: info.name.trim(),
        phone: info.phone.trim() || null,
        email: info.email.trim() || null,
        interest: info.interest.trim() || null,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast(t("common.success"));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const saveInfo = () => {
    if (!info.name.trim()) return;
    // Same soft checks as the manual-add dialog — filled-but-invalid stays.
    const next: typeof infoErrors = {};
    if (info.email.trim() && !EMAIL_RE.test(info.email.trim())) next.email = t("datafix.emailInvalid");
    if (info.phone.trim() && !PHONE_RE.test(info.phone.trim())) next.phone = t("datafix.phoneInvalid");
    setInfoErrors(next);
    if (next.email || next.phone) return;
    infoMut.mutate();
  };

  const statusMut = useMutation({
    mutationFn: (v: { id: string; status: LeadStatus }) => api.leads.update(v.id, { status: v.status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast(t("biz.leads.statusUpdated"));
    },
    onError: (err) => {
      // The Select updated optimistically — roll it back so the sheet doesn't
      // keep showing a status the server rejected (the snapshot lead never
      // re-syncs from the list).
      setStatus(lead.status);
      toast.error(t("common.error"), { description: errorMessage(err) });
    },
  });

  const notesMut = useMutation({
    mutationFn: () => api.leads.update(lead.id, { notes }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast(t("biz.leads.notesSaved"));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  return (
    <div className="flex h-full flex-col">
      <SheetHeader>
        <div className="flex items-center gap-3">
          <Avatar name={lead.name} className="size-11" />
          <div className="min-w-0">
            <SheetTitle className="truncate">{lead.name}</SheetTitle>
            <SheetDescription>
              <Badge variant="outline" className="mt-0.5">
                {sourceLabel(lead, t)}
              </Badge>
            </SheetDescription>
          </div>
        </div>
      </SheetHeader>

      <ScrollArea className="flex-1 [&>[data-slot=scroll-area-viewport]]:overscroll-contain">
        <div className="flex flex-col gap-4 px-4 pb-4">
        <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="lead-edit-name">{t("common.name")}</Label>
            <Input
              id="lead-edit-name"
              value={info.name}
              onChange={(e) => setInfo((s) => ({ ...s, name: e.target.value }))}
              disabled={!canAgent || infoMut.isPending}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="lead-edit-phone">{t("common.phone")}</Label>
            <Input
              id="lead-edit-phone"
              value={info.phone}
              onChange={(e) => {
                setInfo((s) => ({ ...s, phone: e.target.value }));
                if (infoErrors.phone) setInfoErrors((p) => ({ ...p, phone: undefined }));
              }}
              dir="ltr"
              inputMode="tel"
              disabled={!canAgent || infoMut.isPending}
              aria-invalid={!!infoErrors.phone}
            />
            {infoErrors.phone ? (
              <p className="text-xs text-destructive" role="alert">{infoErrors.phone}</p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="lead-edit-email">{t("common.email")}</Label>
            <Input
              id="lead-edit-email"
              value={info.email}
              onChange={(e) => {
                setInfo((s) => ({ ...s, email: e.target.value }));
                if (infoErrors.email) setInfoErrors((p) => ({ ...p, email: undefined }));
              }}
              dir="ltr"
              type="email"
              inputMode="email"
              disabled={!canAgent || infoMut.isPending}
              aria-invalid={!!infoErrors.email}
            />
            {infoErrors.email ? (
              <p className="text-xs text-destructive" role="alert">{infoErrors.email}</p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="lead-edit-interest">{t("biz.leads.interest")}</Label>
            <Input
              id="lead-edit-interest"
              value={info.interest}
              onChange={(e) => setInfo((s) => ({ ...s, interest: e.target.value }))}
              disabled={!canAgent || infoMut.isPending}
            />
          </div>
          <div className="min-w-0 sm:col-span-2">
            <p className="text-xs font-medium text-muted-foreground">{t("biz.leads.colCreated")}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm tabular-nums">
              <CalendarClock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              {fmtDateTime(lead.createdAt, lang)}
            </p>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <p className="text-xs font-medium text-muted-foreground">{t("biz.leads.colAssignee")}</p>
            <p className="mt-0.5 text-sm">{lead.assignedUserName ?? "—"}</p>
          </div>
          {canAgent ? (
            <div className="sm:col-span-2">
              <Button
                size="sm"
                onClick={saveInfo}
                disabled={infoMut.isPending || !infoDirty || !info.name.trim()}
              >
                {infoMut.isPending ? <Spinner className="size-4" /> : null}
                {t("common.save")}
              </Button>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-muted-foreground">{t("biz.leads.colStatus")}</p>
          {canAgent ? (
            <Select
              value={status}
              onValueChange={(v) => {
                setStatus(v as LeadStatus);
                statusMut.mutate({ id: lead.id, status: v as LeadStatus });
              }}
              disabled={statusMut.isPending}
            >
              <SelectTrigger size="sm" className="w-full" aria-label={t("biz.leads.colStatus")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LEAD_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {t(`status.${s}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div>
              <StatusBadge status={lead.status} />
            </div>
          )}
        </div>

        <Separator />

        <div className="flex flex-col gap-2">
          <Label htmlFor="lead-notes">
            {t("biz.leads.notes")}
          </Label>
          <Textarea
            id="lead-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t("biz.leads.notesPh")}
            rows={4}
            disabled={!canAgent}
          />
          {canAgent && (
            <Button
              size="sm"
              onClick={() => notesMut.mutate()}
              disabled={notesMut.isPending || notes === (lead.notes ?? "")}
            >
              {t("biz.leads.saveNotes")}
            </Button>
          )}
        </div>
      </div>
      </ScrollArea>

      {lead.conversationId && (
        <div className="border-t p-4">
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => onOpenConversation(lead.conversationId as string)}
          >
            <MessageSquareText className="flip-rtl" aria-hidden />
            {t("biz.leads.openConversation")}
          </Button>
        </div>
      )}
    </div>
  );
}

// ── manual add dialog ─────────────────────────────────────────────────────────

function AddLeadDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();

  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [interest, setInterest] = React.useState("");
  // Inline field errors (email/phone) — validated on submit, cleared on change.
  const [errors, setErrors] = React.useState<{ phone?: string; email?: string }>({});

  const createMut = useMutation({
    mutationFn: () =>
      api.leads.create({
        name: name.trim(),
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        interest: interest.trim() || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast(t("biz.leads.toastCreated"));
      setName("");
      setPhone("");
      setEmail("");
      setInterest("");
      setErrors({});
      onOpenChange(false);
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const closeWithReset = (o: boolean) => {
    // Cancelling discards the draft — reopening must not resurrect it.
    if (!o) {
      setName("");
      setPhone("");
      setEmail("");
      setInterest("");
      setErrors({});
    }
    onOpenChange(o);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={closeWithReset}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("biz.leads.addTitle")}</DialogTitle>
          <DialogDescription>{t("biz.leads.addDesc")}</DialogDescription>
        </DialogHeader>
        {/* Form so Enter submits; noValidate — the type="email" native bubble
            would fire before the inline errors below ever render. */}
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || createMut.isPending) return;
            // Optional fields validate only when filled — name stays the one
            // hard requirement.
            const next: typeof errors = {};
            const emailV = email.trim();
            if (emailV && !EMAIL_RE.test(emailV)) next.email = t("datafix.emailInvalid");
            const phoneV = phone.trim();
            if (phoneV && !PHONE_RE.test(phoneV)) next.phone = t("datafix.phoneInvalid");
            setErrors(next);
            if (next.email || next.phone) return;
            createMut.mutate();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="add-lead-name">{t("common.name")}</Label>
            <Input id="add-lead-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-lead-phone">{t("common.phone")}</Label>
              <Input
                id="add-lead-phone"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (errors.phone) setErrors((p) => ({ ...p, phone: undefined }));
                }}
                dir="ltr"
                inputMode="tel"
                aria-invalid={!!errors.phone}
                aria-describedby={errors.phone ? "add-lead-phone-error" : undefined}
              />
              {errors.phone ? (
                <p id="add-lead-phone-error" className="text-xs text-destructive" role="alert">
                  {errors.phone}
                </p>
              ) : null}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-lead-email">{t("common.email")}</Label>
              <Input
                id="add-lead-email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errors.email) setErrors((p) => ({ ...p, email: undefined }));
                }}
                dir="ltr"
                inputMode="email"
                type="email"
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? "add-lead-email-error" : undefined}
              />
              {errors.email ? (
                <p id="add-lead-email-error" className="text-xs text-destructive" role="alert">
                  {errors.email}
                </p>
              ) : null}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="add-lead-interest">{t("biz.leads.interest")}</Label>
            <Input id="add-lead-interest" value={interest} onChange={(e) => setInterest(e.target.value)} />
          </div>
          <DialogFooter>
            {/* Same reset path as overlay/Esc cancel — a raw onOpenChange(false)
                here would resurrect the typed draft on reopen. */}
            <Button type="button" variant="outline" onClick={() => closeWithReset(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!name.trim() || createMut.isPending}>
              <UserPlus aria-hidden />
              {t("common.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
