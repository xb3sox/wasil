"use client";
// Leads table — skeleton + data table + pagination (presentational; mutations
// arrive as whole objects so isPending travels with them).

import type { InfiniteData, UseInfiniteQueryResult, UseMutationResult } from "@tanstack/react-query";
import type { LeadDTO, LeadStatus } from "@/lib/types";
import { useI18n } from "@/lib/i18n";
import { fmtRelative } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Pagination, PaginationContent, PaginationItem } from "@/components/ui/pagination";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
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
  return (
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
                    onClick={() => onSelectLead(lead)}
                  >
                    <TableCell>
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
                          className="size-11 text-muted-foreground hover:text-destructive sm:size-9"
                          aria-label={`${t("datafix.leadDeleteTitle")} — ${lead.name}`}
                          disabled={deleteMut.isPending}
                          onClick={() => onRequestDelete(lead)}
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
                  className="w-full min-w-56 text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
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
  );
}
