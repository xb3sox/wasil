"use client";
// KnowledgeView — org-wide knowledge base: stats header + shared SourceManager.
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrRetry, PageHeader, StatCard } from "@/components/shared/ui-bits";
import { SourceManager } from "@/components/app/agents/source-manager";
import { BookOpen, CircleCheck, CircleAlert, LoaderCircle } from "lucide-react";

export function KnowledgeView() {
  const { t, lang } = useI18n();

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

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("agents.kvTitle")} subtitle={t("agents.kvSubtitle")} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t("agents.smTotal")} value={fmtNumber(stats.total, lang)} icon={BookOpen} loading={sourcesQ.isLoading} />
        <StatCard label={t("agents.smReady")} value={fmtNumber(stats.ready, lang)} icon={CircleCheck} loading={sourcesQ.isLoading} tone="success" />
        <StatCard label={t("agents.smProcessing")} value={fmtNumber(stats.processing, lang)} icon={LoaderCircle} loading={sourcesQ.isLoading} tone="warning" />
        <StatCard label={t("agents.smFailed")} value={fmtNumber(stats.failed, lang)} icon={CircleAlert} loading={sourcesQ.isLoading} />
      </div>

      {sourcesQ.isError ? (
        <ErrRetry onRetry={() => void sourcesQ.refetch()} />
      ) : null}

      <SourceManager
        showAgentFilter
        // View-level states (org-wide page) — override SourceManager's
        // built-in agent-detail ones. Loading rows mirror the inbox list
        // skeleton; the empty state is knowledge-page specific copy. The
        // toolbar (incl. the Add-source button) stays visible in both.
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
        emptyState={<EmptyState icon={BookOpen} title={t("agents.kvEmptyTitle")} description={t("agents.kvEmptyDesc")} />}
      />
    </div>
  );
}
