"use client";
// Leads table — skeleton + shared DataTable (ISSUE-101 B3b) + server load-more.
// Row click opens the details sheet; the status Select and the delete button
// stop propagation so interactive cells don't trigger the row click.

import type { InfiniteData, UseInfiniteQueryResult, UseMutationResult } from "@tanstack/react-query";
import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import type { LeadDTO, LeadStatus } from "@/lib/types";
import { useI18n } from "@/lib/i18n";
import { fmtRelative } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DataTable } from "@/components/shared/data-table";
import { Avatar, Spinner, StatusBadge } from "@/components/shared/ui-bits";
import { Trash2 } from "lucide-react";
import { LEAD_STATUSES, sourceLabel } from "./leads-shared";

type LeadPage = { leads: LeadDTO[]; hasMore: boolean };

export function LeadsTableSkeleton() {
  const { t } = useI18n();
  return (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[26%]">{t("biz.leads.colName")}</TableHead>
                <TableHead className="hidden lg:table-cell">{t("biz.leads.colInterest")}</TableHead>
                {/* min/max (not fixed w-) so Arabic status labels never clip. */}
                <TableHead className="min-w-36 max-w-52">{t("biz.leads.colStatus")}</TableHead>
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
                    <Skeleton className="h-8 w-full max-w-44" />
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
  );
}

export function LeadsTable({
  leads,
  leadsQ,
  canAgent,
  statusMut,
  deleteMut,
  onSelectLead,
  onRequestDelete,
}: {
  leads: LeadDTO[];
  leadsQ: UseInfiniteQueryResult<InfiniteData<LeadPage>, Error>;
  canAgent: boolean;
  statusMut: UseMutationResult<LeadDTO, Error, { id: string; status: LeadStatus }>;
  deleteMut: UseMutationResult<{ ok: true }, Error, LeadDTO>;
  onSelectLead: (lead: LeadDTO) => void;
  onRequestDelete: (lead: LeadDTO) => void;
}) {
  const { t, lang } = useI18n();

  // Column defs rebuild only when action availability / pending state flips.
  const columns = useMemo<ColumnDef<LeadDTO, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        id: "lead",
        meta: { label: t("biz.leads.colName") },
        header: () => t("biz.leads.colName"),
        cell: ({ row }) => {
          const lead = row.original;
          return (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectLead(lead);
              }}
              className="flex items-center gap-2.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 rounded-md"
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
          );
        },
      },
      {
        accessorKey: "interest",
        meta: { label: t("biz.leads.colInterest"), th: "hidden lg:table-cell", td: "hidden lg:table-cell" },
        header: () => t("biz.leads.colInterest"),
        enableSorting: false,
        cell: ({ getValue }) => (
          <span className="line-clamp-2 max-w-[220px] text-sm text-muted-foreground">
            {(getValue() as string) || "—"}
          </span>
        ),
      },
      {
        accessorKey: "status",
        meta: { label: t("biz.leads.colStatus"), th: "min-w-36 max-w-52" },
        header: () => t("biz.leads.colStatus"),
        enableSorting: false,
        cell: ({ row }) => {
          const lead = row.original;
          return (
            // stopPropagation: opening the status dropdown must not open the
            // details sheet (same guard the hand-rolled table had).
            <div className="w-full min-w-32" onClick={(e) => e.stopPropagation()}>
              {canAgent ? (
                <Select
                  value={lead.status}
                  onValueChange={(v) => statusMut.mutate({ id: lead.id, status: v as LeadStatus })}
                  disabled={statusMut.isPending}
                >
                  <SelectTrigger
                    size="sm"
                    className="w-full"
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
            </div>
          );
        },
      },
      {
        id: "source",
        accessorFn: (l) => sourceLabel(l, t),
        meta: { label: t("biz.leads.colSource"), th: "hidden md:table-cell", td: "hidden md:table-cell" },
        header: () => t("biz.leads.colSource"),
        enableSorting: false,
        cell: ({ row }) => <Badge variant="outline">{sourceLabel(row.original, t)}</Badge>,
      },
      {
        accessorKey: "assignedUserName",
        meta: { label: t("biz.leads.colAssignee"), th: "hidden lg:table-cell", td: "hidden lg:table-cell text-sm text-muted-foreground" },
        header: () => t("biz.leads.colAssignee"),
        cell: ({ getValue }) => <span dir="auto">{(getValue() as string | null) ?? "—"}</span>,
      },
      {
        accessorKey: "createdAt",
        meta: { label: t("biz.leads.colCreated"), th: "hidden md:table-cell", td: "hidden md:table-cell whitespace-nowrap text-sm text-muted-foreground tabular-nums" },
        header: () => t("biz.leads.colCreated"),
        cell: ({ getValue }) => fmtRelative(String(getValue()), lang),
      },
      {
        id: "__actions",
        meta: { th: "text-end", td: "text-end" },
        header: () => null,
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) =>
          canAgent ? (
            <div className="flex items-center justify-end" onClick={(e) => e.stopPropagation()}>
              <Button
                variant="ghost"
                size="icon"
                className="size-11 text-muted-foreground hover:text-destructive sm:size-9"
                aria-label={`${t("datafix.leadDeleteTitle")} — ${row.original.name}`}
                disabled={deleteMut.isPending}
                onClick={() => onRequestDelete(row.original)}
              >
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </div>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mutations are stable objects
    [t, lang, canAgent, statusMut.isPending, deleteMut.isPending, onSelectLead, onRequestDelete],
  );

  return (
    <>
      <DataTable
        columns={columns}
        data={leads}
        emptyTitle={t("biz.leads.noMatch")}
        emptyDescription={t("biz.leads.noMatchHint")}
        pageSize={0}
        onRowClick={onSelectLead}
        rowClassName="cursor-pointer"
        bodyClassName="rounded-xl bg-card"
        caption={t("biz.leads.title")}
      />
      {/* Load-more — bare ghost button (same as contacts/appointments). */}
      {leadsQ.hasNextPage ? (
        <Button
          variant="ghost"
          className="min-h-11 w-full text-muted-foreground sm:min-h-9"
          disabled={leadsQ.isFetchingNextPage}
          onClick={() => leadsQ.fetchNextPage()}
        >
          {leadsQ.isFetchingNextPage ? <Spinner className="size-4" /> : null}
          {t("inbox.loadMore")}
        </Button>
      ) : null}
    </>
  );
}
