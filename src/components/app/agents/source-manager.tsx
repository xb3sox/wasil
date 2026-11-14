"use client";
// SourceManager — shared knowledge-sources table (agent tab + org-wide view).
// ISSUE-087 mechanical split: the add dialog, preview sheet and table moved to
// sibling modules (source-add-dialog / source-preview-sheet / source-table) —
// this file keeps state, queries, mutations and composition.
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useApp, can } from "@/lib/store";
import { pluralAr, useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import type { KnowledgeSourceDTO } from "@/lib/types";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, destructiveDialogAction, Spinner, ErrRetry, SearchField } from "@/components/shared/ui-bits";
import { AddSourceDialog, type AddKind } from "./source-add-dialog";
import { SourcePreviewSheet } from "./source-preview-sheet";
import { SourceTable } from "./source-table";
import {
  BookOpen, CircleAlert, Link as LinkIcon,
  FileType2, MessageSquareQuote, Plus, Search,
} from "lucide-react";

export function SourceManager({
  agentId,
  showAgentFilter = false,
  /** Optional view-level overrides for the list's loading/zero-states —
   *  defaults keep the built-in skeleton/EmptyState (agent-detail tab). */
  loadingState,
  emptyState,
  errorState,
}: {
  agentId?: string;
  showAgentFilter?: boolean;
  loadingState?: React.ReactNode;
  emptyState?: React.ReactNode;
  /** View-level error override — lets a page replace the inline alert with the shared ErrRetry. */
  errorState?: React.ReactNode;
}) {
  const { t, lang } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
  const qc = useQueryClient();
  const canManage = can(activeRole, "AGENT_MANAGER");

  const [search, setSearch] = React.useState("");
  const [agentFilter, setAgentFilter] = React.useState<string>("all");
  const [addKind, setAddKind] = React.useState<AddKind | null>(null);
  const [previewId, setPreviewId] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<KnowledgeSourceDTO | null>(null);

  const effectiveAgentId = agentId ?? (agentFilter !== "all" ? agentFilter : undefined);
  // Org-wide view: the agent filter must drive BOTH the cache key and the
  // query — otherwise the dropdown renders but the list never changes.
  const qKey = agentId ?? agentFilter;

  const sourcesQ = useQuery({
    queryKey: ["knowledge", qKey],
    queryFn: () => api.knowledge.list(effectiveAgentId ? { agentId: effectiveAgentId } : undefined),
    // Poll only while something is actually processing — and never hammer a
    // failing endpoint (the 3s tick + retry:1 would double-fire forever).
    refetchInterval: (q) => {
      if (q.state.error || !q.state.data) return false;
      return q.state.data.some((s) => s.status === "PENDING" || s.status === "PROCESSING") ? 3000 : false;
    },
  });

  const agentsQ = useQuery({
    queryKey: ["agents"],
    queryFn: () => api.agents.list(),
    staleTime: 30_000,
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

  const filtered = React.useMemo(() => {
    const term = search.trim().toLowerCase();
    return sources.filter((s) => {
      if (term && !s.title.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [sources, search]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["knowledge", qKey] });
    qc.invalidateQueries({ queryKey: ["knowledge"] });
  };

  const addTextMut = useMutation({
    mutationFn: (v: { title: string; text: string }) => api.knowledge.addText({ ...v, agentId: effectiveAgentId }),
    onSuccess: (src) => {
      // R3 (FN-4): extraction failures return 201 with status:"FAILED" — a
      // success toast contradicted the outcome; the list + reprocess button
      // remain the recovery path.
      if (src?.status === "FAILED") {
        toast.error(t("common.error"), { description: src.error || undefined });
      } else {
        toast.success(t("agents.smAddedToast"));
      }
      invalidate();
      setAddKind(null);
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const addFaqMut = useMutation({
    mutationFn: (v: { question: string; answer: string }) => api.knowledge.addFaq({ ...v, agentId: effectiveAgentId }),
    onSuccess: (src) => {
      // R3 (FN-4): same FAILED outcome as text sources above.
      if (src?.status === "FAILED") {
        toast.error(t("common.error"), { description: src.error || undefined });
      } else {
        toast.success(t("agents.smAddedToast"));
      }
      invalidate();
      setAddKind(null);
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const addUrlMut = useMutation({
    // `crawl` rides along as an extra JSON field — api.ts's addUrl signature
    // doesn't declare it yet (spread props skip excess-property checks) and the
    // URL route accepts it optionally.
    mutationFn: (v: { url: string; crawl?: boolean }) => api.knowledge.addUrl({ ...v, agentId: effectiveAgentId }),
    onSuccess: (src, vars) => {
      const info = src as KnowledgeSourceDTO & { pagesFound?: number; pagesFailed?: number };
      if (info.status === "FAILED") {
        // R3 (FN-4): crawl failures land as FAILED rows too — no success toast.
        toast.error(t("common.error"), { description: info.error || undefined });
      } else if (vars.crawl) {
        // Interpolated numbers stay plain Latin digits in both locales.
        // R4 (ISSUE-065): pluralAr noun agreement — 3–10 must take the Arabic
        // plural noun ("صفحات"), not the singular ("8 صفحة" was ungrammatical).
        const found = info.pagesFound ?? 1;
        const failed = info.pagesFailed ?? 0;
        const parts = [
          pluralAr(found, {
            one: t("crawler.crawled", { pages: found }),
            few: t("crawler.crawledFew", { pages: found }),
            many: t("crawler.crawled", { pages: found }),
          }),
        ];
        if (failed)
          parts.push(
            pluralAr(failed, {
              one: t("crawler.crawlFailed", { failed }),
              few: t("crawler.crawlFailedFew", { failed }),
              many: t("crawler.crawlFailed", { failed }),
            }),
          );
        toast.success(parts.join(" · "));
      } else {
        toast.success(t("agents.smAddedToast"));
      }
      invalidate();
      setAddKind(null);
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const reprocessMut = useMutation({
    mutationFn: (id: string) => api.knowledge.reprocess(id),
    onSuccess: () => {
      toast.success(t("agents.smReprocessedToast"));
      invalidate();
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => api.knowledge.remove(id),
    onSuccess: () => {
      toast.success(t("agents.smDeletedToast"));
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  return (
    <div className="flex flex-col gap-3">
      {/* Stats chips */}
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary" className="gap-1.5">
          <BookOpen className="size-3" aria-hidden />
          {t("agents.smTotal")}: {fmtNumber(stats.total, lang)}
        </Badge>
        <Badge variant="success" className="gap-1.5">
          {t("agents.smReady")}: {fmtNumber(stats.ready, lang)}
        </Badge>
        <Badge variant="warning" className="gap-1.5">
          {t("agents.smProcessing")}: {fmtNumber(stats.processing, lang)}
        </Badge>
        {stats.failed > 0 ? (
          <Badge variant="destructive" className="gap-1.5">
            <CircleAlert className="size-3" aria-hidden />
            {t("agents.smFailed")}: {fmtNumber(stats.failed, lang)}
          </Badge>
        ) : null}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder={t("agents.smSearchPh")}
          className="min-w-0 flex-1 sm:max-w-xs"
        />
        {showAgentFilter ? (
          <Select value={agentFilter} onValueChange={setAgentFilter}>
            <SelectTrigger className="min-w-44 max-w-56" aria-label={t("agents.smAgent")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("agents.smAllAgents")}</SelectItem>
              {(agentsQ.data ?? []).map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        {canManage ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm">
                <Plus className="size-4" aria-hidden />
                {t("agents.smAdd")}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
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
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={-1} className="inline-block rounded-md">
                <Button size="sm" disabled>
                  <Plus className="size-4" aria-hidden />
                  {t("agents.smAdd")}
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>{t("agents.noPermission")}</TooltipContent>
          </Tooltip>
        )}
      </div>

      {/* Table */}
      {sourcesQ.isLoading ? (
        loadingState ?? (
          <div className="flex flex-col gap-2 rounded-xl border bg-card p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        )
      ) : sourcesQ.isError ? (
        // DS-03 rule: query-level failure renders the shared ErrRetry.
        errorState ?? <ErrRetry onRetry={() => void sourcesQ.refetch()} errorMessage={errorMessage(sourcesQ.error)} />
      ) : sources.length === 0 ? (
        emptyState ?? <EmptyState icon={BookOpen} title={t("agents.smEmptyTitle")} description={t("agents.smEmptyDesc")} />
      ) : filtered.length === 0 ? (
        // Search filtered everything out — this is a "no match", not an empty
        // database; telling users to add sources here would mislead them.
        <EmptyState icon={Search} title={t("agents.smNoMatch")} description={t("agents.smNoMatchDesc")} />
      ) : (
        <SourceTable
          filtered={filtered}
          agents={agentsQ.data ?? []}
          canManage={canManage}
          onPreview={setPreviewId}
          onReprocess={(id) => reprocessMut.mutate(id)}
          onDelete={setDeleteTarget}
        />
      )}

      {/* Add dialogs */}
      <AddSourceDialog
        kind={addKind}
        onClose={() => setAddKind(null)}
        onUrl={(url, crawl) => addUrlMut.mutate({ url, crawl })}
        urlBusy={addUrlMut.isPending}
        onText={(title, text) => addTextMut.mutate({ title, text })}
        textBusy={addTextMut.isPending}
        onFaq={(question, answer) => addFaqMut.mutate({ question, answer })}
        faqBusy={addFaqMut.isPending}
      />

      {/* Preview sheet */}
      <SourcePreviewSheet previewId={previewId} onClose={() => setPreviewId(null)} />

      {/* Delete confirm */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("agents.smDeleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("agents.smDeleteDesc", { title: deleteTarget?.title ?? "" })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className={destructiveDialogAction}
              disabled={removeMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deleteTarget) removeMut.mutate(deleteTarget.id);
              }}
            >
              {removeMut.isPending ? <Spinner /> : null}
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
