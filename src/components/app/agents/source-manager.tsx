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
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { EmptyState, destructiveDialogAction, Spinner, ErrRetry } from "@/components/shared/ui-bits";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { AddSourceDialog, type AddKind } from "./source-add-dialog";
import { SourcePreviewSheet } from "./source-preview-sheet";
import { SourceTable } from "./source-table";
import {
  BookOpen, ChevronsUpDown, CircleAlert, FileUp, Link as LinkIcon,
  FileType2, MessageSquareQuote, Plus, Search, X,
} from "lucide-react";

export type SourceStatusFilter = "ALL" | "READY" | "PROCESSING" | "FAILED";

export function SourceManager({
  agentId,
  showAgentFilter = false,
  /** Optional view-level overrides for the list's loading/zero-states —
   *  defaults keep the built-in skeleton/EmptyState (agent-detail tab). */
  loadingState,
  emptyState,
  errorState,
  /** Controlled status filter (org-wide view hoists it to render its own
   *  FilterChips row); when omitted the manager owns an internal one. */
  statusFilter,
  onStatusFilterChange,
  /** Controlled add-dialog kind — lets a parent view open the add flow from
   *  its own empty-state CTA; when omitted the manager owns it internally. */
  addKind,
  onAddKindChange,
}: {
  agentId?: string;
  showAgentFilter?: boolean;
  loadingState?: React.ReactNode;
  emptyState?: React.ReactNode;
  /** View-level error override — lets a page replace the inline alert with the shared ErrRetry. */
  errorState?: React.ReactNode;
  statusFilter?: SourceStatusFilter;
  onStatusFilterChange?: (f: SourceStatusFilter) => void;
  addKind?: AddKind | null;
  onAddKindChange?: (k: AddKind | null) => void;
}) {
  const { t, lang } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
  const qc = useQueryClient();
  const canManage = can(activeRole, "AGENT_MANAGER");

  const [search, setSearch] = React.useState("");
  const [agentFilter, setAgentFilter] = React.useState<string>("all");
  const [agentPickerOpen, setAgentPickerOpen] = React.useState(false);
  const [internalKind, setInternalKind] = React.useState<AddKind | null>(null);
  const [internalStatusFilter, setInternalStatusFilter] = React.useState<SourceStatusFilter>("ALL");
  const [previewId, setPreviewId] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<KnowledgeSourceDTO | null>(null);

  // Controlled-if-provided: the org view hoists addKind/statusFilter, the
  // agent-detail tab uses the internal states untouched.
  const activeAddKind = addKind !== undefined ? addKind : internalKind;
  const setAddKind = (k: AddKind | null) => {
    setInternalKind(k);
    onAddKindChange?.(k);
  };
  const activeStatusFilter = statusFilter ?? internalStatusFilter;
  const setStatusFilter = (f: SourceStatusFilter) => {
    setInternalStatusFilter(f);
    onStatusFilterChange?.(f);
  };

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
      if (activeStatusFilter === "READY" && s.status !== "READY") return false;
      if (activeStatusFilter === "PROCESSING" && s.status !== "PENDING" && s.status !== "PROCESSING") return false;
      if (activeStatusFilter === "FAILED" && s.status !== "FAILED") return false;
      return true;
    });
  }, [sources, search, activeStatusFilter]);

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

  const addFileMut = useMutation({
    mutationFn: (file: File) => api.knowledge.uploadFile(file, effectiveAgentId ?? undefined),
    onSuccess: (src) => {
      // Same FAILED-row contract as text/faq/url adds (FN-4).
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

  /** Stats badge as a status-filter toggle (aria-pressed, active = ringed). */
  const statusToggleCls = (active: boolean) =>
    cn(
      "rounded-md transition focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
      active && "ring-2 ring-primary ring-offset-2 ring-offset-background",
    );

  return (
    <div className="flex flex-col gap-3">
      {/* Stats chips — Processing/Failed are clickable status-filter toggles. */}
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary" className="gap-1.5">
          <BookOpen className="size-3" aria-hidden />
          {t("agents.smTotal")}: {fmtNumber(stats.total, lang)}
        </Badge>
        <Badge variant="success" className="gap-1.5">
          {t("agents.smReady")}: {fmtNumber(stats.ready, lang)}
        </Badge>
        <button
          type="button"
          className={statusToggleCls(activeStatusFilter === "PROCESSING")}
          aria-pressed={activeStatusFilter === "PROCESSING"}
          onClick={() => setStatusFilter(activeStatusFilter === "PROCESSING" ? "ALL" : "PROCESSING")}
          title={t("common.status")}
        >
          <Badge variant="warning" className="gap-1.5">
            {t("agents.smProcessing")}: {fmtNumber(stats.processing, lang)}
          </Badge>
        </button>
        {stats.failed > 0 ? (
          <button
            type="button"
            className={statusToggleCls(activeStatusFilter === "FAILED")}
            aria-pressed={activeStatusFilter === "FAILED"}
            onClick={() => setStatusFilter(activeStatusFilter === "FAILED" ? "ALL" : "FAILED")}
            title={t("common.status")}
          >
            <Badge variant="destructive" className="gap-1.5">
              <CircleAlert className="size-3" aria-hidden />
              {t("agents.smFailed")}: {fmtNumber(stats.failed, lang)}
            </Badge>
          </button>
        ) : null}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Search — kit InputGroup (ISSUE-101 B1): addon icon + clear chip. */}
        <InputGroup className="min-w-0 flex-1 sm:max-w-xs">
          <InputGroupAddon align="inline-start">
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("agents.smSearchPh")}
            aria-label={t("agents.smSearchPh")}
          />
          {search ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                onClick={() => setSearch("")}
                aria-label={t("inboxfix.clearSearch")}
              >
                <X aria-hidden />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>
        {showAgentFilter ? (
          // ISSUE-101 B6 (B6b): agent lists grow — a plain Select has no search
          // and stops scaling. Canonical shadcn Combobox (Popover + Command):
          // type-to-filter runs over agent NAMES (not ids), so the picker stays
          // usable as the roster grows. agentFilter/effectiveAgentId/qKey are
          // untouched — only the picker surface changed. The kit CommandItem
          // gates its own trailing Check on data-checked, so selection state is
          // expressed through that attribute instead of an extra Check child.
          <Popover open={agentPickerOpen} onOpenChange={setAgentPickerOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                aria-expanded={agentPickerOpen}
                aria-label={t("agents.smAgent")}
                size="sm"
                className="min-w-44 max-w-56 w-full justify-between"
              >
                <span className="min-w-0 truncate">
                  {(agentsQ.data ?? []).find((a) => a.id === agentFilter)?.name ?? t("agents.smAllAgents")}
                </span>
                <ChevronsUpDown className="text-muted-foreground shrink-0" aria-hidden />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
              <Command>
                <CommandInput placeholder={t("uifix.kb.searchAgents")} />
                <CommandList className="max-h-60">
                  <CommandEmpty>{t("uifix.kb.noAgentsMatch")}</CommandEmpty>
                  <CommandGroup>
                    <CommandItem
                      value={t("agents.smAllAgents")}
                      data-checked={agentFilter === "all" || undefined}
                      onSelect={() => {
                        setAgentFilter("all");
                        setAgentPickerOpen(false);
                      }}
                    >
                      {t("agents.smAllAgents")}
                    </CommandItem>
                    {(agentsQ.data ?? []).map((a) => (
                      <CommandItem
                        key={a.id}
                        value={a.name}
                        data-checked={agentFilter === a.id || undefined}
                        onSelect={() => {
                          setAgentFilter(a.id);
                          setAgentPickerOpen(false);
                        }}
                      >
                        {a.name}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        ) : null}
        {canManage ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm">
                <Plus aria-hidden />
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
              <DropdownMenuItem onSelect={() => setAddKind("file")}>
                <FileUp className="size-4" aria-hidden />
                {t("agents.typeFILE")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={-1} className="inline-block rounded-md">
                <Button size="sm" disabled>
                  <Plus aria-hidden />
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
          // role="status" + aria-busy — parity with the knowledge-view override.
          <div className="flex flex-col gap-2 rounded-xl border bg-card p-4" role="status" aria-busy="true" aria-label={t("agents.kvLoading")}>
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
        // Search/status filtered everything out — this is a "no match", not an
        // empty database; telling users to add sources here would mislead them.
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
        kind={activeAddKind}
        onClose={() => setAddKind(null)}
        onUrl={(url, crawl) => addUrlMut.mutate({ url, crawl })}
        urlBusy={addUrlMut.isPending}
        onText={(title, text) => addTextMut.mutate({ title, text })}
        textBusy={addTextMut.isPending}
        onFaq={(question, answer) => addFaqMut.mutate({ question, answer })}
        faqBusy={addFaqMut.isPending}
        onFile={(file) => addFileMut.mutate(file)}
        fileBusy={addFileMut.isPending}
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
