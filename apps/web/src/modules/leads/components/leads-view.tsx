"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Card } from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Skeleton } from "@workspace/ui-web/skeleton";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui-web/table";

import { AgentEmptyState } from "~/modules/agents/components/agent-empty-state";
import { PageHeader } from "~/modules/common/layout/dashboard/page-header";
import {
  AgentSelect,
  DateRangeFilter,
  SearchField,
  StatusChips,
} from "~/modules/common/records/filters";
import { dayRangeToIso, formatDateTime } from "~/modules/common/records/format";
import { SetUpAgentLink } from "~/modules/common/records/set-up-agent-link";
import { useDebouncedValue } from "~/modules/common/records/use-debounced-value";
import { useSelectedParam } from "~/modules/common/records/use-selected-param";
import {
  useAgents,
  useMembers,
} from "~/modules/common/records/use-workspace-lookups";
import { TurboLink as Link } from "~/modules/common/turbo-link";
import { ChannelIcon } from "~/modules/inbox/components/conversation-meta";
import { formatRelativeTime } from "~/modules/inbox/lib/format";
import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

import { leads } from "../lib/api";
import { LEAD_STATUSES, leadLabel, leadPreview } from "../lib/state";
import { LeadSheet } from "./lead-sheet";
import { LeadStatusBadge } from "./lead-status";

import type { LeadFilters } from "../lib/api";
import type { LeadStatus } from "../lib/state";
import type { LeadSummary } from "../lib/types";

const SEARCH_DEBOUNCE_MS = 300;

export function LeadsView() {
  const { activeOrganization } = useActiveOrganization();
  if (!activeOrganization) return <ViewSkeleton />;
  return (
    <Leads
      organizationId={activeOrganization.id}
      organizationSlug={activeOrganization.slug}
    />
  );
}

function Leads({
  organizationId,
  organizationSlug,
}: {
  organizationId: string;
  organizationSlug: string;
}) {
  const { t } = useTranslation("dashboard");
  const [status, setStatus] = useState<LeadStatus | undefined>();
  const [agentId, setAgentId] = useState<string | undefined>();
  const [searchInput, setSearchInput] = useState("");
  const [range, setRange] = useState({ from: "", to: "" });
  const typed = searchInput.trim();
  const search = useDebouncedValue(typed, SEARCH_DEBOUNCE_MS);

  const { agents, nameOf: agentName } = useAgents(organizationId);
  const { members, ready: membersReady } = useMembers(organizationId);
  const selection = useSelectedParam("lead");

  const filters: LeadFilters = useMemo(
    () => ({ status, agentId, search, ...dayRangeToIso(range.from, range.to) }),
    [status, agentId, search, range],
  );
  const hasFilters = Boolean(
    status || agentId || typed || range.from || range.to,
  );

  const query = useInfiniteQuery(leads.queries.list(organizationId, filters));
  const rows = useMemo(
    () => (query.data?.pages ?? []).flatMap((page) => page.leads),
    [query.data],
  );
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const isLoading = query.isPending || typed !== search;

  const clearFilters = () => {
    setStatus(undefined);
    setAgentId(undefined);
    setSearchInput("");
    setRange({ from: "", to: "" });
  };

  return (
    <div className="flex w-full min-w-0 flex-col gap-6">
      <PageHeader
        title={t("leads.title")}
        description={t("leads.description")}
      />

      <Card className="flex min-w-0 flex-col gap-3 p-3 sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <SearchField
            value={searchInput}
            onChange={setSearchInput}
            label={t("leads.searchLabel")}
            placeholder={t("leads.searchPlaceholder")}
          />
          <AgentSelect agents={agents} value={agentId} onChange={setAgentId} />
          <DateRangeFilter
            from={range.from}
            to={range.to}
            onChange={setRange}
          />
          {hasFilters ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <Icons.X aria-hidden />
              {t("records.clearFilters")}
            </Button>
          ) : null}
        </div>
        <StatusChips
          statuses={LEAD_STATUSES}
          value={status}
          onChange={setStatus}
          label={t("leads.statusFilterLabel")}
          labelOf={(s) => t(`leads.status.${s}`)}
        />
      </Card>

      {query.isError ? (
        <AgentEmptyState
          icon={<Icons.TriangleAlert />}
          title={t("leads.listError")}
        >
          <Button variant="outline" onClick={() => void query.refetch()}>
            {t("records.retry")}
          </Button>
        </AgentEmptyState>
      ) : isLoading ? (
        <ListSkeleton label={t("leads.loading")} />
      ) : rows.length === 0 ? (
        hasFilters ? (
          <AgentEmptyState
            icon={<Icons.Filter />}
            title={t("leads.emptyFilteredTitle")}
            description={t("leads.emptyFilteredDescription")}
          >
            <Button variant="outline" onClick={clearFilters}>
              {t("records.clearFilters")}
            </Button>
          </AgentEmptyState>
        ) : (
          <AgentEmptyState
            icon={<Icons.UsersRound />}
            title={t("leads.emptyTitle")}
            description={t("leads.emptyDescription")}
          >
            <SetUpAgentLink organizationSlug={organizationSlug} />
          </AgentEmptyState>
        )
      ) : (
        <>
          <LeadsTable
            rows={rows}
            hrefFor={(id) => selection.hrefFor(id)}
            selectedId={selection.selected}
            agentName={agentName}
          />
          <LeadsCards
            rows={rows}
            hrefFor={(id) => selection.hrefFor(id)}
            selectedId={selection.selected}
            agentName={agentName}
          />
          {hasNextPage ? (
            <Button
              variant="outline"
              className="self-center"
              disabled={isFetchingNextPage}
              onClick={() => void fetchNextPage()}
            >
              {isFetchingNextPage
                ? t("records.loadingMore")
                : t("records.loadMore")}
            </Button>
          ) : null}
        </>
      )}

      <LeadSheet
        organizationId={organizationId}
        organizationSlug={organizationSlug}
        leadId={selection.selected}
        agentName={agentName}
        members={members}
        membersReady={membersReady}
        onClose={selection.close}
      />
    </div>
  );
}

interface RowsProps {
  rows: readonly LeadSummary[];
  hrefFor: (id: string) => string;
  selectedId: string | undefined;
  agentName: (id: string) => string | undefined;
}

/** Wide screens: a real table. Below `lg` the cards below are shown instead. */
function LeadsTable({ rows, hrefFor, selectedId, agentName }: RowsProps) {
  const { t, i18n } = useTranslation("dashboard");
  const router = useRouter();
  return (
    <div className="bg-card hidden overflow-hidden rounded-lg border lg:block">
      <Table>
        <TableCaption className="sr-only">{t("leads.tableLabel")}</TableCaption>
        <TableHeader className="bg-muted/60">
          <TableRow>
            <TableHead scope="col">{t("leads.fields.name")}</TableHead>
            <TableHead scope="col">{t("leads.columns.contact")}</TableHead>
            <TableHead scope="col">{t("leads.fields.interest")}</TableHead>
            <TableHead scope="col">{t("leads.columns.sourceAgent")}</TableHead>
            <TableHead scope="col">{t("leads.fields.status")}</TableHead>
            <TableHead scope="col">{t("leads.fields.created")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((lead) => {
            const preview = leadPreview(lead);
            return (
              <TableRow
                key={lead.id}
                data-lead-id={lead.id}
                data-state={lead.id === selectedId ? "selected" : undefined}
                // Compact rows: ≤ 56px at 1440 (#289).
                className="hover:bg-accent/60 data-[state=selected]:bg-accent cursor-pointer [&>td]:py-1.5"
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest("a,button")) return;
                  router.push(hrefFor(lead.id), { scroll: false });
                }}
              >
                <TableCell className="max-w-48">
                  <Link
                    href={hrefFor(lead.id)}
                    scroll={false}
                    className="focus-visible:outline-ring block min-h-6 min-w-6 truncate font-medium outline-none hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <bdi>{leadLabel(lead, t("leads.guest"))}</bdi>
                  </Link>
                  {lead.company ? (
                    <span className="text-muted-foreground block truncate text-xs">
                      <bdi>{lead.company}</bdi>
                    </span>
                  ) : null}
                </TableCell>
                <TableCell>
                  <ContactLines phone={lead.phone} email={lead.email} />
                </TableCell>
                <TableCell className="max-w-64 whitespace-normal">
                  {preview ? (
                    <span className="line-clamp-2 text-sm">
                      <bdi>{preview}</bdi>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      {t("records.notProvided")}
                    </span>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-0.5">
                    <ChannelLabel channel={lead.source} />
                    <span className="text-muted-foreground text-xs">
                      {agentName(lead.agentId)}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <LeadStatusBadge status={lead.status} />
                </TableCell>
                <TableCell>
                  <time
                    dateTime={lead.createdAt}
                    title={formatDateTime(lead.createdAt, i18n.language)}
                    className="text-muted-foreground text-sm whitespace-nowrap"
                  >
                    {formatRelativeTime(lead.createdAt, i18n.language)}
                  </time>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** Narrow screens: one card per lead, the whole card opens the sheet. */
function LeadsCards({ rows, hrefFor, selectedId, agentName }: RowsProps) {
  const { t, i18n } = useTranslation("dashboard");
  return (
    <ul
      aria-label={t("leads.listLabel")}
      className="flex flex-col gap-2 lg:hidden"
    >
      {rows.map((lead) => {
        const preview = leadPreview(lead);
        return (
          <li key={lead.id}>
            <Link
              href={hrefFor(lead.id)}
              scroll={false}
              aria-current={lead.id === selectedId ? "true" : undefined}
              className="bg-card hover:bg-accent/60 focus-visible:outline-ring aria-[current=true]:bg-accent flex flex-col gap-3 rounded-lg border p-4 outline-none focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <div className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="bg-accent text-accent-foreground grid size-8 shrink-0 place-items-center rounded-lg"
                >
                  <Icons.UserRound className="size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">
                  <bdi>{leadLabel(lead, t("leads.guest"))}</bdi>
                </span>
                {/* #289: never clipped at 390 — the name truncates, the badge
                    keeps its full pill shape (shrink-0). */}
                <span className="shrink-0">
                  <LeadStatusBadge status={lead.status} />
                </span>
              </div>
              <ContactLines phone={lead.phone} email={lead.email} />
              {preview ? (
                <p className="text-muted-foreground line-clamp-2 text-sm">
                  <bdi>{preview}</bdi>
                </p>
              ) : null}
              <div className="text-muted-foreground flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
                <ChannelLabel channel={lead.source} />
                <span aria-hidden>·</span>
                <span className="min-w-0 truncate">
                  {agentName(lead.agentId)}
                </span>
                <time dateTime={lead.createdAt} className="ms-auto shrink-0">
                  {formatRelativeTime(lead.createdAt, i18n.language)}
                </time>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ContactLines({
  phone,
  email,
}: {
  phone: string | null;
  email: string | null;
}) {
  const { t } = useTranslation("dashboard");
  if (!phone && !email) {
    return (
      <span className="text-muted-foreground text-sm">
        {t("records.notProvided")}
      </span>
    );
  }
  return (
    <div className="flex min-w-0 flex-col text-sm">
      {phone ? (
        <bdi dir="ltr" className="truncate text-start">
          {phone}
        </bdi>
      ) : null}
      {email ? (
        <bdi dir="ltr" className="text-muted-foreground truncate text-start">
          {email}
        </bdi>
      ) : null}
    </div>
  );
}

function ChannelLabel({ channel }: { channel: LeadSummary["source"] }) {
  const { t } = useTranslation("dashboard");
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <ChannelIcon channel={channel} />
      {t(`inbox.channels.${channel}`)}
    </span>
  );
}

function ListSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-2">
      {Array.from({ length: 6 }, (_, i) => (
        <div
          key={i}
          className="bg-card flex flex-col gap-2 rounded-lg border p-3"
        >
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      ))}
    </div>
  );
}

function ViewSkeleton() {
  return (
    <div className="flex w-full min-w-0 flex-col gap-6">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
