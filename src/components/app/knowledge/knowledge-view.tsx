"use client";
// KnowledgeView — org-wide knowledge base: stats header + shared SourceManager.
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { can, useApp } from "@/lib/store";
import { fmtNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { RefreshCcwDot } from "lucide-react";
import { EmptyState, ErrRetry, FilterChips, PageHeader, Spinner } from "@/components/shared/ui-bits";
import { StatCard } from "@/components/shared/stat-card";
import { SourceManager, type SourceStatusFilter } from "@/components/app/agents/source-manager";
import type { AddKind } from "@/components/app/agents/source-add-dialog";
import {
  BookOpen, CircleCheck, CircleAlert, FileType2,
  Link as LinkIcon, LoaderCircle, MessageSquareQuote, Plus,
} from "lucide-react";

const STATUS_FILTERS: SourceStatusFilter[] = ["ALL", "READY", "PROCESSING", "FAILED"];

/** Live-processing loader — StatCard renders icons through IconChip (className
 *  only), so the spin class rides along on the icon itself. */
const SpinLoaderIcon = (({ className }: { className?: string }) => (
  <LoaderCircle className={cn(className, "animate-spin")} />
)) as unknown as typeof LoaderCircle;

export function KnowledgeView() {
  const { t, lang } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
  const isAdmin = can(activeRole, "ADMIN");

  // Hoisted add-dialog state — the view's empty-state CTA opens the SAME
  // dialog SourceManager owns (controlled addKind, no duplicate mutation wiring).
  const [addKind, setAddKind] = React.useState<AddKind | null>(null);
  const [statusFilter, setStatusFilter] = React.useState<SourceStatusFilter>("ALL");

  const sourcesQ = useQuery({
    // Same key SourceManager uses for the unfiltered list — one fetch + one
    // cache entry instead of two identical GETs that could briefly disagree.
    queryKey: ["knowledge", "all"],
    queryFn: () => api.knowledge.list(),
    // Poll only while something is processing; never hammer a failing endpoint.
    refetchInterval: (q) => {
      if (q.state.error || !q.state.data) return false;
      return q.state.data.some((s) => s.status === "PENDING" || s.status === "PROCESSING") ? 3000 : false;
    },
  });

  const sources = React.useMemo(() => sourcesQ.data ?? [], [sourcesQ.data]);
  const stats = React.useMemo(
    () => ({
      total: sources.length,
      ready: sources.filter((s) => s.status === "READY").length,
      processing: sources.filter((s) => s.status === "PENDING" || s.status === "PROCESSING").length,
      failed: sources.filter((s) => s.status === "FAILED").length,
    }),
    [sources],
  );

  const addMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" aria-hidden />
          {t("agents.smAdd")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        <DropdownMenuItem onSelect={() => setAddKind("url")}>
          <LinkIcon className="size-4" aria-hidden />
          {t("agents.typeURL")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setAddKind("text")}>
          <FileType2 className="size-4" aria-hidden />
          {t("agents.typeTEXT")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setAddKind("faq")}>
          <MessageSquareQuote className="size-4" aria-hidden />
          {t("agents.typeFAQ")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("agents.kvTitle")}
        subtitle={t("agents.kvSubtitle")}
        actions={isAdmin ? <ReindexButton /> : undefined}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t("agents.smTotal")} value={fmtNumber(stats.total, lang)} icon={BookOpen} loading={sourcesQ.isLoading} />
        <StatCard label={t("agents.smReady")} value={fmtNumber(stats.ready, lang)} icon={CircleCheck} loading={sourcesQ.isLoading} tone="success" />
        <StatCard
          label={t("agents.smProcessing")}
          value={fmtNumber(stats.processing, lang)}
          // The icon spins only while something is actually processing.
          icon={stats.processing > 0 ? SpinLoaderIcon : LoaderCircle}
          loading={sourcesQ.isLoading}
          tone="warning"
        />
        <StatCard label={t("agents.smFailed")} value={fmtNumber(stats.failed, lang)} icon={CircleAlert} loading={sourcesQ.isLoading} />
      </div>

      {/* Status filter — wired into SourceManager's (controlled) statusFilter. */}
      <FilterChips
        value={statusFilter}
        onValueChange={setStatusFilter}
        options={STATUS_FILTERS.map((f) => ({
          value: f,
          label: t(f === "ALL" ? "agents.filterAll" : f === "READY" ? "agents.smReady" : f === "PROCESSING" ? "agents.smProcessing" : "agents.smFailed"),
        }))}
        label={t("common.status")}
      />

      <SourceManager
        showAgentFilter
        // Controlled state — the chips row above and the stats badges inside
        // SourceManager drive the SAME filter; addKind lets the empty-state
        // CTA below open the shared add dialog.
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        addKind={addKind}
        onAddKindChange={setAddKind}
        // View-level states (org-wide page) — override SourceManager's
        // built-in agent-detail ones. Loading rows mirror the inbox list
        // skeleton; the empty state is knowledge-page specific copy. The
        // toolbar (incl. the Add-source button) stays visible in both.
        errorState={<ErrRetry onRetry={() => void sourcesQ.refetch()} errorMessage={errorMessage(sourcesQ.error)} />}
        loadingState={
          <div className="flex flex-col gap-2 rounded-xl border bg-card p-4" role="status" aria-label={t("agents.kvLoading")} aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="size-9 shrink-0 rounded-lg" />
                <div className="min-w-0 flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-3.5 w-2/5" />
                  <Skeleton className="h-3 w-1/4" />
                </div>
                <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
              </div>
            ))}
          </div>
        }
        emptyState={
          <EmptyState
            icon={BookOpen}
            title={t("agents.kvEmptyTitle")}
            description={t("agents.kvEmptyDesc")}
            action={addMenu}
          />
        }
      />
    </div>
  );
}

/**
 * ADMIN-only maintenance action — the backend POST /api/knowledge/reindex
 * was previously unreachable from the product, leaving stale-model chunks
 * stranded after an embedding-engine upgrade. A no-op when everything is
 * current (0 sources / 0 chunks reported).
 */
function ReindexButton() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const reindexMut = useMutation({
    mutationFn: () => api.knowledge.reindex(),
    onSuccess: (res) => {
      toast.success(t("agents.knReindexDone", {
        sources: fmtNumber(res.sources, lang),
        chunks: fmtNumber(res.chunks, lang),
      }));
      qc.invalidateQueries({ queryKey: ["knowledge", "all"] });
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });
  const btn = (
    <Button variant="outline" size="sm" onClick={() => reindexMut.mutate()} disabled={reindexMut.isPending}>
      {reindexMut.isPending ? <Spinner className="size-4" /> : <RefreshCcwDot className="size-4" aria-hidden />}
      {t("agents.knReindex")}
    </Button>
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>{btn}</TooltipTrigger>
      <TooltipContent className="max-w-72">{t("agents.knReindexSub")}</TooltipContent>
    </Tooltip>
  );
}
