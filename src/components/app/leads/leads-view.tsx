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
import { fmtNumber } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import type { LeadDTO, LeadStatus } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { toast } from "sonner";
import { destructiveDialogAction, EmptyState, PageHeader, Spinner, ErrRetry, FilterChips } from "@/components/shared/ui-bits";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Download, Plus, Search, UserPlus, X } from "lucide-react";
import { LEAD_STATUSES } from "./leads-shared";
import { LeadsTable, LeadsTableSkeleton } from "./leads-table";
import { LeadSheetBody } from "./lead-details-sheet";
import { AddLeadDialog } from "./lead-add-dialog";

export function LeadsView() {
  const { t, lang } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
  const navigate = useApp((s) => s.navigate);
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
  // Current filters ride along as status/q — NOTE: GET /api/leads/export does
  // not read query params today (full-org dump), so they are harmless hints;
  // the success toast below therefore claims nothing about filtering.
  const [exporting, setExporting] = React.useState(false);
  const exportCsv = () => {
    setExporting(true);
    const params = new URLSearchParams();
    if (statusF !== "ALL") params.set("status", statusF);
    if (dq) params.set("q", dq);
    const qs = params.toString();
    downloadCsv(`/api/leads/export${qs ? `?${qs}` : ""}`, "leads.csv")
      .then(() =>
        toast.success(t("exports.exportCsv"), { description: t("exports.exportHint") }),
      )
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
      toast.success(t("biz.leads.statusUpdated"));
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
      toast.success(t("datafix.leadDeleted"));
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
              {exporting ? <Spinner className="size-4" /> : <Download aria-hidden />}
              {t("exports.exportCsv")}
            </Button>
            {canAgent && (
              <Button size="sm" className="min-h-11 sm:min-h-8" onClick={() => setAddOpen(true)}>
                <Plus aria-hidden />
                {t("biz.leads.addManual")}
              </Button>
            )}
          </>
        }
      />

      {/* Filters — kit InputGroup search + FilterChips (ISSUE-059/101). */}
      <div className="flex flex-col gap-3">
        {/* Search — kit InputGroup: leading addon icon + trailing clear; the
            kit's logical paddings mirror the box in RTL automatically. */}
        <InputGroup className="max-w-sm">
          <InputGroupAddon align="inline-start">
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("biz.leads.searchPh")}
            aria-label={t("biz.leads.searchPh")}
          />
          {q ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                onClick={() => setQ("")}
                aria-label={t("inboxfix.clearSearch")}
              >
                <X aria-hidden />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>
        <FilterChips
          value={statusF}
          onValueChange={setStatusF}
          options={(["ALL", ...LEAD_STATUSES] as const).map((s) => ({
            value: s,
            label: s === "ALL" ? t("common.all") : t(`status.${s}`),
          }))}
          label={t("common.status")}
        />
      </div>

      {/* Table */}
      {leadsQ.isLoading ? (
        <LeadsTableSkeleton />
      ) : leadsQ.isError ? (
        // DS-03 rule: query-level failure renders the shared ErrRetry.
        <ErrRetry onRetry={() => leadsQ.refetch()} errorMessage={errorMessage(leadsQ.error)} />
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
        <LeadsTable
          leads={leads}
          leadsQ={leadsQ}
          canAgent={canAgent}
          statusMut={statusMut}
          deleteMut={deleteMut}
          onSelectLead={setSheetLead}
          onRequestDelete={setDeleteTarget}
        />
      )}

      {/* Details sheet — self-guarding: the discard-confirm for unsaved edits
          lives inside LeadSheetBody (X/Esc/overlay all go through it). */}
      {sheetLead ? (
        <LeadSheetBody
          key={sheetLead.id}
          lead={sheetLead}
          onClose={() => setSheetLead(null)}
          onOpenConversation={openConversation}
        />
      ) : null}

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
