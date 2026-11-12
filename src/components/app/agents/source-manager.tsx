"use client";
// SourceManager — shared knowledge-sources table (agent tab + org-wide view).
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useApp, can } from "@/lib/store";
import { pluralAr, useI18n } from "@/lib/i18n";
import { fmtNumber, fmtRelative } from "@/lib/format";
import { isValidHttpUrl } from "@/lib/utils";
import type { KnowledgeSourceDTO, KnowledgeType } from "@/lib/types";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge, EmptyState, destructiveDialogAction, Spinner, ErrRetry, SearchField, IconChip } from "@/components/shared/ui-bits";
import {
  BookOpen, CircleAlert, Ellipsis, Eye, FileText, FileType2, Link as LinkIcon,
  MessageSquareQuote, Plus, RotateCcw, Search, Trash2,
} from "lucide-react";

// ARCH-01: the FILE tab is gone — /api/knowledge/upload does not exist yet
// (ISSUE-015); URL / TEXT / FAQ remain fully working.
type AddKind = "url" | "text" | "faq";

function sourceTypeIcon(type: KnowledgeType): React.ComponentType<{ className?: string }> {
  if (type === "URL") return LinkIcon;
  if (type === "FAQ") return MessageSquareQuote;
  if (type === "TEXT") return FileType2;
  return FileText;
}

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

  const previewQ = useQuery({
    queryKey: ["knowledge-detail", previewId],
    queryFn: () => api.knowledge.get(previewId as string),
    enabled: !!previewId,
    staleTime: 0,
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

  const agentName = (id?: string | null) => (id ? (agentsQ.data?.find((a) => a.id === id)?.name ?? t("agents.smScopeOrg")) : t("agents.smScopeOrg"));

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
        <div className="scroll-slim max-h-[480px] overflow-y-auto rounded-xl border bg-card">
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-card">
              <TableRow>
                <TableHead>{t("agents.smColSource")}</TableHead>
                <TableHead className="hidden md:table-cell">{t("agents.smColScope")}</TableHead>
                <TableHead>{t("agents.smColStatus")}</TableHead>
                <TableHead className="hidden sm:table-cell">{t("agents.smColSize")}</TableHead>
                <TableHead className="hidden sm:table-cell">{t("agents.smColUpdated")}</TableHead>
                <TableHead className="w-10" aria-label={t("common.actions")} />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="max-w-52">
                    <div className="flex items-start gap-2">
                      <IconChip icon={sourceTypeIcon(s.type)} size="sm" className="mt-0.5" />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium" title={s.title}>
                          {s.title}
                        </div>
                        {s.status === "FAILED" && s.error ? (
                          <div className="truncate text-2xs text-destructive" title={s.error}>
                            {s.error}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden text-xs text-muted-foreground md:table-cell">{agentName(s.agentId)}</TableCell>
                  <TableCell>
                    {s.status === "FAILED" && s.error ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="inline-block cursor-help">
                            <StatusBadge status={s.status} />
                          </span>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-64">{s.error}</TooltipContent>
                      </Tooltip>
                    ) : (
                      <StatusBadge status={s.status} />
                    )}
                  </TableCell>
                  <TableCell className="hidden text-xs text-muted-foreground tabular-nums sm:table-cell">
                    {typeof s.charCount === "number" ? t("agents.smChars", { count: fmtNumber(s.charCount, lang) }) : "—"}
                    {typeof s.chunkCount === "number" && s.chunkCount > 0 ? (
                      <span className="block">{t("agents.smChunks", { count: fmtNumber(s.chunkCount, lang) })}</span>
                    ) : null}
                  </TableCell>
                  <TableCell className="hidden text-xs text-muted-foreground tabular-nums sm:table-cell">
                    {s.lastProcessedAt ? fmtRelative(s.lastProcessedAt, lang) : t("agents.smNever")}
                  </TableCell>
                  <TableCell>
                    {canManage ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="size-11 sm:size-9" aria-label={t("common.actions")}>
                            <Ellipsis className="size-4" aria-hidden />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-40">
                          <DropdownMenuItem onSelect={() => setPreviewId(s.id)}>
                            <Eye className="size-4" aria-hidden />
                            {t("agents.smPreview")}
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => reprocessMut.mutate(s.id)}>
                            <RotateCcw className="size-4" aria-hidden />
                            {t("agents.smReprocess")}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onSelect={() => setDeleteTarget(s)}>
                            <Trash2 className="size-4" aria-hidden />
                            {t("agents.smDelete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span tabIndex={-1} className="inline-block rounded-md">
                            <Button variant="ghost" size="icon" className="size-11 sm:size-9" disabled aria-label={t("common.actions")}>
                              <Ellipsis className="size-4" aria-hidden />
                            </Button>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>{t("agents.noPermission")}</TooltipContent>
                      </Tooltip>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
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
      <Sheet open={!!previewId} onOpenChange={(o) => { if (!o) setPreviewId(null); }}>
        <SheetContent side={lang === "ar" ? "left" : "right"} className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
          <SheetHeader className="border-b px-4 py-3">
            <SheetTitle className="truncate text-start">{previewQ.data?.title ?? t("agents.smPreviewTitle")}</SheetTitle>
            {previewQ.data ? (
              <div className="flex items-center gap-2 pt-1">
                <StatusBadge status={previewQ.data.status} />
                {typeof previewQ.data.charCount === "number" ? (
                  <span className="text-xs text-muted-foreground">
                    {pluralAr(previewQ.data.charCount, {
                      one: t("agents.smChars", { count: fmtNumber(previewQ.data.charCount, lang) }),
                      few: t("agents.smCharsFew", { count: fmtNumber(previewQ.data.charCount, lang) }),
                      many: t("agents.smChars", { count: fmtNumber(previewQ.data.charCount, lang) }),
                    })}
                  </span>
                ) : null}
              </div>
            ) : null}
          </SheetHeader>
          <div className="scroll-slim flex flex-1 flex-col gap-2 overflow-y-auto p-4">
            {previewQ.isLoading ? (
              [0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)
            ) : previewQ.isError ? (
              <div className="flex flex-col items-center gap-2 py-6">
                <p className="flex items-center gap-1.5 text-sm text-destructive">
                  <CircleAlert className="size-4" aria-hidden />
                  {t("common.error")}
                </p>
                <Button variant="outline" size="sm" onClick={() => void previewQ.refetch()}>
                  <RotateCcw className="size-3.5" aria-hidden />
                  {t("common.retry")}
                </Button>
              </div>
            ) : (previewQ.data?.chunks ?? []).length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{t("agents.smNoChunks")}</p>
            ) : (
              (previewQ.data?.chunks ?? []).map((c) => (
                <div key={c.id} className="rounded-lg border bg-background p-3">
                  <div className="mb-1 text-3xs font-semibold text-primary">#{c.idx + 1}</div>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{c.content}</p>
                </div>
              ))
            )}
          </div>
        </SheetContent>
      </Sheet>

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

/** Add-source dialog — one Dialog, dynamic body per kind (URL / TEXT / FAQ). */
function AddSourceDialog({
  kind,
  onClose,
  onUrl,
  urlBusy,
  onText,
  textBusy,
  onFaq,
  faqBusy,
}: {
  kind: AddKind | null;
  onClose: () => void;
  onUrl: (url: string, crawl: boolean) => void;
  urlBusy: boolean;
  onText: (title: string, text: string) => void;
  textBusy: boolean;
  onFaq: (question: string, answer: string) => void;
  faqBusy: boolean;
}) {
  const { t } = useI18n();
  const [url, setUrl] = React.useState("");
  // Soft URL validation — the inline error and disabled submit only kick in
  // after the first submit attempt, but an invalid URL is never submitted.
  const [urlTouched, setUrlTouched] = React.useState(false);
  const [crawl, setCrawl] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [text, setText] = React.useState("");
  const [question, setQuestion] = React.useState("");
  const [answer, setAnswer] = React.useState("");

  const normalizeUrl = (raw: string) => (/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(raw) ? raw : `https://${raw}`);
  const urlValid = isValidHttpUrl(normalizeUrl(url.trim()));
  const showUrlError = urlTouched && !urlValid;

  React.useEffect(() => {
    if (kind) {
      setUrl("");
      setUrlTouched(false);
      setCrawl(false);
      setTitle("");
      setText("");
      setQuestion("");
      setAnswer("");
    }
  }, [kind]);

  const busy = kind === "url" ? urlBusy : kind === "text" ? textBusy : faqBusy;
  const titleKey = kind === "url" ? "agents.smDialogTitleUrl" : kind === "text" ? "agents.smDialogTitleText" : "agents.smDialogTitleFaq";

  const submit = () => {
    if (!kind) return;
    if (kind === "url") {
      const u = normalizeUrl(url.trim());
      // Auto-prepend https:// for protocol-less input — parity with the wizard.
      if (!isValidHttpUrl(u)) {
        setUrlTouched(true); // first failed attempt — inline error, submit disabled until fixed
        return;
      }
      onUrl(u, crawl);
      return;
    }
    if (kind === "text") {
      if (!title.trim() || !text.trim()) return;
      onText(title.trim(), text.trim());
      return;
    }
    if (!question.trim() || !answer.trim()) return;
    onFaq(question.trim(), answer.trim());
  };

  return (
    <Dialog open={!!kind} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t(titleKey)}</DialogTitle>
          <DialogDescription className="sr-only">{t("agents.smAdd")}</DialogDescription>
        </DialogHeader>

        {/* Form so Enter submits from any field — the plain submit button
            ignored it (audit r5, parity with the wizard + inbox composer). */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex flex-col gap-4"
        >

        {kind === "url" ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="sm-url">{t("agents.knUrlLabel")}</Label>
              <Input
                id="sm-url"
                dir="ltr"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={t("agents.knUrlPh")}
                aria-invalid={showUrlError}
                aria-describedby={showUrlError ? "sm-url-error" : undefined}
              />
              {showUrlError ? (
                <p id="sm-url-error" className="text-xs text-destructive" role="alert">{t("agents.urlInvalid")}</p>
              ) : (
                <p className="text-xs text-muted-foreground">{t("agents.smUrlNote")}</p>
              )}
            </div>
            <label
              htmlFor="sm-url-crawl"
              className="flex cursor-pointer items-start gap-2.5 rounded-lg border bg-muted/30 p-3 transition-colors hover:bg-muted/50"
            >
              <Checkbox id="sm-url-crawl" checked={crawl} onCheckedChange={(v) => setCrawl(v === true)} disabled={busy} className="mt-0.5" />
              <span className="min-w-0 flex flex-col gap-0.5">
                <span className="block text-sm font-medium leading-snug">{t("crawler.crawlOption")}</span>
                <span className="block text-xs text-muted-foreground leading-snug">{t("crawler.crawlHint")}</span>
              </span>
            </label>
          </div>
        ) : null}

        {kind === "text" ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sm-text-title">{t("agents.knTextTitle")}</Label>
              <Input id="sm-text-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("agents.knTextTitlePh")} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sm-text-body">{t("agents.knTextContent")}</Label>
              <Textarea id="sm-text-body" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("agents.knTextContentPh")} className="scroll-slim" />
            </div>
          </div>
        ) : null}

        {kind === "faq" ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sm-faq-q">{t("agents.knFaqQ")}</Label>
              <Input id="sm-faq-q" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t("agents.knFaqQPh")} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sm-faq-a">{t("agents.knFaqA")}</Label>
              <Textarea id="sm-faq-a" rows={4} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={t("agents.knFaqAPh")} className="scroll-slim" />
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            disabled={
              busy ||
              (kind === "url" ? showUrlError || url.trim().length < 4 : kind === "text" ? !title.trim() || !text.trim() : !question.trim() || !answer.trim())
            }
          >
            {busy ? <Spinner /> : null}
            {t("common.add")}
          </Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
