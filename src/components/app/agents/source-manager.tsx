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
import { StatusBadge, EmptyState, destructiveDialogAction, Spinner } from "@/components/shared/ui-bits";
import {
  BookOpen, CircleAlert, Ellipsis, Eye, FileText, FileType2, FolderUp, Link as LinkIcon,
  MessageSquareQuote, Paperclip, Plus, RotateCcw, Search, Trash2, X,
} from "lucide-react";

type AddKind = "file" | "url" | "text" | "faq";
const MAX_FILE_BYTES = 10 * 1024 * 1024;

function TypeIcon({ type }: { type: KnowledgeType }) {
  if (type === "URL") return <LinkIcon className="size-4" aria-hidden />;
  if (type === "FAQ") return <MessageSquareQuote className="size-4" aria-hidden />;
  if (type === "TEXT") return <FileType2 className="size-4" aria-hidden />;
  return <FileText className="size-4" aria-hidden />;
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
  const { activeRole } = useApp();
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
    onSuccess: () => {
      toast(t("agents.smAddedToast"));
      invalidate();
      setAddKind(null);
    },
    onError: (err) => toast(t("common.error"), { description: errorMessage(err) }),
  });

  const addFaqMut = useMutation({
    mutationFn: (v: { question: string; answer: string }) => api.knowledge.addFaq({ ...v, agentId: effectiveAgentId }),
    onSuccess: () => {
      toast(t("agents.smAddedToast"));
      invalidate();
      setAddKind(null);
    },
    onError: (err) => toast(t("common.error"), { description: errorMessage(err) }),
  });

  const addUrlMut = useMutation({
    // `crawl` rides along as an extra JSON field — api.ts's addUrl signature
    // doesn't declare it yet (spread props skip excess-property checks) and the
    // URL route accepts it optionally.
    mutationFn: (v: { url: string; crawl?: boolean }) => api.knowledge.addUrl({ ...v, agentId: effectiveAgentId }),
    onSuccess: (src, vars) => {
      const info = src as KnowledgeSourceDTO & { pagesFound?: number; pagesFailed?: number };
      if (vars.crawl) {
        // Interpolated numbers stay plain Latin digits in both locales.
        const parts = [t("crawler.crawled", { pages: info.pagesFound ?? 1 })];
        if (info.pagesFailed) parts.push(t("crawler.crawlFailed", { failed: info.pagesFailed }));
        toast(parts.join(" · "));
      } else {
        toast(t("agents.smAddedToast"));
      }
      invalidate();
      setAddKind(null);
    },
    onError: (err) => toast(t("common.error"), { description: errorMessage(err) }),
  });

  const uploadMut = useMutation({
    mutationFn: (v: { file: File }) => api.knowledge.uploadFile(v.file, effectiveAgentId),
    onSuccess: () => {
      toast(t("agents.smAddedToast"));
      invalidate();
      setAddKind(null);
    },
    onError: (err) => toast(t("common.error"), { description: errorMessage(err) }),
  });

  const reprocessMut = useMutation({
    mutationFn: (id: string) => api.knowledge.reprocess(id),
    onSuccess: () => {
      toast(t("agents.smReprocessedToast"));
      invalidate();
    },
    onError: (err) => toast(t("common.error"), { description: errorMessage(err) }),
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => api.knowledge.remove(id),
    onSuccess: () => {
      toast(t("agents.smDeletedToast"));
      invalidate();
      setDeleteTarget(null);
    },
    onError: (err) => toast(t("common.error"), { description: errorMessage(err) }),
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
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("agents.smSearchPh")} className="ps-8" aria-label={t("agents.smSearchPh")} />
        </div>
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
              <DropdownMenuItem onSelect={() => setAddKind("file")}>
                <Paperclip className="size-4" aria-hidden />
                {t("agents.typeFILE")}
              </DropdownMenuItem>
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
        errorState ?? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
            <span className="flex-1">{errorMessage(sourcesQ.error)}</span>
            <Button variant="outline" size="sm" onClick={() => void sourcesQ.refetch()}>
              {t("common.retry")}
            </Button>
          </div>
        )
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
                      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <TypeIcon type={s.type} />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium" title={s.title}>
                          {s.title}
                        </div>
                        {s.status === "FAILED" && s.error ? (
                          <div className="truncate text-[11px] text-destructive" title={s.error}>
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
                          <Button variant="ghost" size="icon" className="size-9" aria-label={t("common.actions")}>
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
                            <Button variant="ghost" size="icon" className="size-9" disabled aria-label={t("common.actions")}>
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
        onFile={(file) => uploadMut.mutate({ file })}
        uploadBusy={uploadMut.isPending}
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
                  <div className="mb-1 text-[10px] font-semibold text-primary">#{c.idx + 1}</div>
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

/** Add-source dialog — one Dialog, dynamic body per kind. */
function AddSourceDialog({
  kind,
  onClose,
  onFile,
  uploadBusy,
  onUrl,
  urlBusy,
  onText,
  textBusy,
  onFaq,
  faqBusy,
}: {
  kind: AddKind | null;
  onClose: () => void;
  onFile: (file: File) => void;
  uploadBusy: boolean;
  onUrl: (url: string, crawl: boolean) => void;
  urlBusy: boolean;
  onText: (title: string, text: string) => void;
  textBusy: boolean;
  onFaq: (question: string, answer: string) => void;
  faqBusy: boolean;
}) {
  const { t } = useI18n();
  const [file, setFile] = React.useState<File | null>(null);
  const [dragOver, setDragOver] = React.useState(false);
  const [url, setUrl] = React.useState("");
  // Soft URL validation — the inline error and disabled submit only kick in
  // after the first submit attempt, but an invalid URL is never submitted.
  const [urlTouched, setUrlTouched] = React.useState(false);
  const [crawl, setCrawl] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [text, setText] = React.useState("");
  const [question, setQuestion] = React.useState("");
  const [answer, setAnswer] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  const normalizeUrl = (raw: string) => (/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(raw) ? raw : `https://${raw}`);
  const urlValid = isValidHttpUrl(normalizeUrl(url.trim()));
  const showUrlError = urlTouched && !urlValid;

  React.useEffect(() => {
    if (kind) {
      setFile(null);
      setDragOver(false);
      setUrl("");
      setUrlTouched(false);
      setCrawl(false);
      setTitle("");
      setText("");
      setQuestion("");
      setAnswer("");
    }
  }, [kind]);

  const pickFile = (f: File | undefined | null) => {
    if (!f) return;
    if (f.size > MAX_FILE_BYTES) {
      toast.error(t("common.error"), { description: t("agents.fileTooLarge") });
      return;
    }
    setFile(f);
  };

  const busy = kind === "file" ? uploadBusy : kind === "url" ? urlBusy : kind === "text" ? textBusy : faqBusy;
  const titleKey = kind === "file" ? "agents.smDialogTitleFile" : kind === "url" ? "agents.smDialogTitleUrl" : kind === "text" ? "agents.smDialogTitleText" : "agents.smDialogTitleFaq";

  const submit = () => {
    if (!kind) return;
    if (kind === "file") {
      if (file) onFile(file);
      return;
    }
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

        {kind === "file" ? (
          <div className="flex flex-col gap-3">
            <div
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") inputRef.current?.click(); }}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                pickFile(e.dataTransfer.files?.[0]);
              }}
              className={cnDrop(dragOver)}
            >
              <FolderUp className="mx-auto size-6 text-muted-foreground" aria-hidden />
              <p className="mt-2 text-sm font-medium">{t("agents.smFileDrop")}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t("agents.smFileTypes")}</p>
              <Button type="button" variant="outline" size="sm" className="mt-3" tabIndex={-1}>
                {t("agents.smChooseFile")}
              </Button>
            </div>
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.txt,.md,.docx"
              className="hidden"
              onChange={(e) => {
                pickFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {file ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2">
                <span className="truncate text-sm">{file.name}</span>
                <button type="button" onClick={() => setFile(null)} className="text-muted-foreground hover:text-foreground" aria-label={t("common.remove")}>
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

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
            type="button"
            onClick={submit}
            disabled={
              busy ||
              (kind === "file" ? !file : kind === "url" ? showUrlError || url.trim().length < 4 : kind === "text" ? !title.trim() || !text.trim() : !question.trim() || !answer.trim())
            }
          >
            {busy ? <Spinner /> : null}
            {t("common.add")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function cnDrop(dragOver: boolean) {
  return `flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
    dragOver ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"
  }`;
}
