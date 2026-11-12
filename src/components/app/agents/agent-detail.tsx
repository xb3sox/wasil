"use client";
// AgentDetail — full agent workspace: overview, playground, knowledge, instructions, actions, channels, settings.
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useApp, can } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtNumber, percent } from "@/lib/format";
import type { AgentActions, AgentDTO, AgentPurpose, ResponseLength, Tone, WidgetConfig } from "@/lib/types";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StatCard, StatusBadge, SectionCard, LoadingBlock, PURPOSE_ICON, destructiveDialogAction, Spinner, ErrRetry, IconChip } from "@/components/shared/ui-bits";
import { WIDGET_PALETTE as WIDGET_COLORS } from "@/lib/widget-brand";
import { SourceManager } from "@/components/app/agents/source-manager";
import { Playground } from "@/components/app/agents/playground";
import {
  Archive, ArrowLeft, CalendarDays, Check, ChevronDown, Copy, Ellipsis, ExternalLink, MessageCircle,
  MessagesSquare, Pause, Play, Plus, Rocket, Sparkles, Trash2, X,
  UserPlus, UserRoundCog,
} from "lucide-react";

// Prompt starters (Chatbase-style chips) — hard cap shown in the UI and enforced on save.
const MAX_PROMPTS = 4;
type StatusAction = "publish" | "pause" | "resume" | "archive" | "duplicate";

/* ── Task 4-b blob widenings ─────────────────────────────────────────────
 * The canonical shapes live in src/lib/types.ts (owned elsewhere); these local
 * intersections add the newer widgetConfig/actions fields at this UI boundary
 * only. The server zod (agent-utils) is the source of truth for constraints.
 * ──────────────────────────────────────────────────────────────────────── */
type WidgetConfigEx = WidgetConfig & {
  delay?: number; // auto-open seconds, 0-60, 0 = off
  hideBranding?: boolean; // white-label v2 — hides the attribution badge
  avatarInitial?: string; // 1-2 letters; empty = derived from displayName
};

type CustomActionMethod = "GET" | "POST";
type CustomAction = {
  id: string;
  name: string;
  description: string;
  method: CustomActionMethod;
  url: string;
  headers?: Record<string, string>;
  body?: string;
  triggerKeywords: string[];
};
type AgentActionsEx = AgentActions & { customActions?: CustomAction[] };

const MAX_CUSTOM_ACTIONS = 3;
const MAX_HEADER_ROWS = 5;

/** Editor draft — headers stay as rows for add/remove; keywords stay as the raw comma text. */
type CustomActionDraft = {
  id: string;
  name: string;
  description: string;
  method: CustomActionMethod;
  url: string;
  headerRows: { _id: string; key: string; value: string }[];
  body: string;
  keywordsRaw: string;
};

/** Per-draft field errors — values are wactions.* dict keys, rendered inline. */
type CaFieldErrors = {
  name?: string;
  desc?: string;
  url?: string;
  keywords?: string;
  body?: string;
  headers?: Record<number, "key" | "value">;
};

function newActionId(): string {
  // randomUUID needs a secure context — fall back for plain-http admin hosts.
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "ca-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

function newRowId(): string {
  // randomUUID needs a secure context — fall back for plain-http admin hosts.
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "row-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

/** Wrap plain string rows (prompt starters, allowed origins) as {id, value} — rows can be removed mid-list, so index keys would recycle row DOM across entries. */
function withIds(list: string[]): { id: string; value: string }[] {
  return list.map((v) => ({ id: newRowId(), value: v }));
}

function newCustomActionDraft(): CustomActionDraft {
  return { id: newActionId(), name: "", description: "", method: "GET", url: "", headerRows: [], body: "", keywordsRaw: "" };
}

function draftFromStored(ca: CustomAction): CustomActionDraft {
  return {
    id: ca.id || newActionId(),
    name: typeof ca.name === "string" ? ca.name : "",
    description: typeof ca.description === "string" ? ca.description : "",
    method: ca.method === "POST" ? "POST" : "GET",
    url: typeof ca.url === "string" ? ca.url : "",
    headerRows: Object.entries(ca.headers ?? {}).map(([key, value]) => ({ _id: newRowId(), key, value: String(value) })),
    body: typeof ca.body === "string" ? ca.body : "",
    keywordsRaw: (Array.isArray(ca.triggerKeywords) ? ca.triggerKeywords : []).join(", "),
  };
}

/** Both Latin and Arabic commas — Arabic-first users naturally type «،». */
function splitKeywords(raw: string): string[] {
  return raw
    .split(/[,،]/)
    .map((k) => k.trim())
    .filter(Boolean);
}

/** Client mirror of the server zod (agent-utils customActionSchema) — inline errors per field. */
function validateDrafts(drafts: CustomActionDraft[]): Record<string, CaFieldErrors> {
  const errors: Record<string, CaFieldErrors> = {};
  for (const d of drafts) {
    const fe: CaFieldErrors = {};
    const name = d.name.trim();
    if (!name || name.length > 60) fe.name = "wactions.errName";
    const desc = d.description.trim();
    if (!desc || desc.length > 200) fe.desc = "wactions.errDesc";
    const url = d.url.trim();
    if (!url || url.length > 500 || !/^https?:\/\//i.test(url)) fe.url = "wactions.errUrl";
    if (d.method === "POST" && d.body.length > 1000) fe.body = "wactions.errBody";
    const kws = splitKeywords(d.keywordsRaw);
    if (!kws.length || kws.length > 10 || kws.some((k) => k.length < 2 || k.length > 40)) fe.keywords = "wactions.errKeywords";
    const headerErrs: Record<number, "key" | "value"> = {};
    d.headerRows.forEach((h, i) => {
      const k = h.key.trim();
      const v = h.value.trim();
      if (!k && !v) return; // fully blank row — dropped on save
      if (!k || k.length > 50) headerErrs[i] = "key";
      else if (!v || v.length > 200) headerErrs[i] = "value";
    });
    if (Object.keys(headerErrs).length) fe.headers = headerErrs;
    if (Object.keys(fe).length) errors[d.id] = fe;
  }
  return errors;
}

function draftsToWire(drafts: CustomActionDraft[]): CustomAction[] {
  return drafts.map((d) => {
    const headers: Record<string, string> = {};
    for (const h of d.headerRows) {
      const k = h.key.trim();
      const v = h.value.trim();
      if (k && v) headers[k] = v;
    }
    const out: CustomAction = {
      id: d.id,
      name: d.name.trim(),
      description: d.description.trim(),
      method: d.method,
      url: d.url.trim(),
      triggerKeywords: splitKeywords(d.keywordsRaw),
    };
    if (Object.keys(headers).length) out.headers = headers;
    if (d.method === "POST" && d.body.trim()) out.body = d.body.trim();
    return out;
  });
}

/** Auto-open delay parsing — accepts Arabic-Indic digits (٥ → 5); null = invalid. */
function parseDelaySeconds(raw: string): number | null {
  const norm = raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim();
  if (!norm) return 0; // empty = off
  if (!/^\d{1,3}$/.test(norm)) return null;
  const n = Math.floor(Number(norm));
  return n >= 0 && n <= 60 ? n : null;
}

export function AgentDetail() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const agentId = useApp((s) => s.agentId);
  const navigate = useApp((s) => s.navigate);
  const activeRole = useApp((s) => s.activeRole);
  const canManage = can(activeRole, "AGENT_MANAGER");
  // Server enforces ADMIN for DELETE /api/agents/[id] — gating here too means
  // AGENT_MANAGERs never see a guaranteed-403 button (mirrors agents-view).
  const canDelete = can(activeRole, "ADMIN");

  const agentQ = useQuery({
    queryKey: ["agent", agentId],
    queryFn: () => api.agents.get(agentId as string),
    enabled: !!agentId,
  });
  const statsQ = useQuery({
    queryKey: ["agent-stats", agentId],
    queryFn: () => api.agents.stats(agentId as string),
    enabled: !!agentId,
    staleTime: 30_000,
  });

  React.useEffect(() => {
    if (!agentId) navigate("agents");
  }, [agentId, navigate]);

  const invalidateAgent = React.useCallback(() => {
    qc.invalidateQueries({ queryKey: ["agent", agentId] });
    qc.invalidateQueries({ queryKey: ["agents"] });
  }, [qc, agentId]);

  const statusMut = useMutation({
    mutationFn: (action: StatusAction) => {
      const id = agentId as string;
      if (action === "publish") return api.agents.publish(id);
      if (action === "pause") return api.agents.pause(id);
      if (action === "resume") return api.agents.resume(id);
      if (action === "archive") return api.agents.archive(id);
      return api.agents.duplicate(id);
    },
    onSuccess: (_d, action) => {
      invalidateAgent();
      if (action === "publish") toast.success(t("agents.published"), { description: t("agents.publishedDesc") });
      else if (action === "pause") toast.success(t("agents.pausedToast"));
      else if (action === "resume") toast.success(t("agents.resumedToast"));
      else if (action === "archive") toast.success(t("agents.archivedToast"));
      else toast.success(t("agents.duplicatedToast"));
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => api.agents.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agents"] });
      toast.success(t("agents.deletedToast"));
      navigate("agents");
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  // Header ⋯ menu delete must confirm first — same irreversible action as the
  // settings-tab danger zone, so it gets the same guard dialog.
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  // ── Unsaved-changes tab guard ─────────────────────────────────────
  // Tab forms (Instructions/Actions/Channels/Settings) keep local drafts and
  // Radix unmounts inactive tab content — switching away discards edits. Tabs
  // therefore run CONTROLLED: onValueChange fires before the switch, and
  // refusing to set the value cancels it; the move happens only after the
  // confirm dialog is accepted.
  const [activeTab, setActiveTab] = React.useState("overview");
  const [pendingTab, setPendingTab] = React.useState<string | null>(null);
  const [dirtyTabs, setDirtyTabs] = React.useState<Record<string, boolean>>({});
  const setTabDirty = React.useCallback((tab: string, dirty: boolean) => {
    setDirtyTabs((prev) => (prev[tab] === dirty ? prev : { ...prev, [tab]: dirty }));
  }, []);
  const onInstructionsDirty = React.useCallback((d: boolean) => setTabDirty("instructions", d), [setTabDirty]);
  const onActionsDirty = React.useCallback((d: boolean) => setTabDirty("actions", d), [setTabDirty]);
  const onChannelsDirty = React.useCallback((d: boolean) => setTabDirty("channels", d), [setTabDirty]);
  const onSettingsDirty = React.useCallback((d: boolean) => setTabDirty("settings", d), [setTabDirty]);

  // Cross-view guard: mirror "any tab dirty" into the store so leaving this
  // view through the sidebar asks before discarding (the tab-switch confirm
  // below only covers moves between tabs).
  const setAgentDirty = useApp((s) => s.setAgentDirty);
  const anyTabDirty = Object.values(dirtyTabs).some(Boolean);
  React.useEffect(() => {
    setAgentDirty(anyTabDirty);
    return () => setAgentDirty(false);
  }, [anyTabDirty, setAgentDirty]);

  const requestTab = (next: string) => {
    if (next === activeTab) return;
    if (dirtyTabs[activeTab]) {
      setPendingTab(next); // stay put — the confirm dialog decides
      return;
    }
    setActiveTab(next);
  };

  // Public share link — copy feedback with a self-clearing check icon.
  const [linkCopied, setLinkCopied] = React.useState(false);
  const linkCopiedTimer = React.useRef<number | null>(null);
  React.useEffect(
    () => () => {
      if (linkCopiedTimer.current !== null) window.clearTimeout(linkCopiedTimer.current);
    },
    [],
  );

  if (!agentId) return <LoadingBlock />;

  if (agentQ.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-9 w-full max-w-xl rounded-lg" />
        <LoadingBlock />
      </div>
    );
  }

  if (agentQ.isError || !agentQ.data) {
    // DS-03 rule: query-level failure renders the shared ErrRetry.
    return <ErrRetry onRetry={() => void agentQ.refetch()} errorMessage={errorMessage(agentQ.error)} />;
  }

  const agent = agentQ.data;
  const Icon = PURPOSE_ICON[agent.purpose] ?? Sparkles;

  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/chat/${agent.publicId}`);
      setLinkCopied(true);
      toast.success(t("agents.linkCopied"));
      if (linkCopiedTimer.current !== null) window.clearTimeout(linkCopiedTimer.current);
      linkCopiedTimer.current = window.setTimeout(() => setLinkCopied(false), 1500);
    } catch {
      toast.error(t("common.error"), { description: t("agents.clipboardFail") });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header card */}
      <section className="rounded-xl border bg-card p-4 sm:p-6" aria-label={agent.name}>
        <div className="flex flex-wrap items-start gap-3">
          <Button variant="ghost" size="icon" className="-ms-2 shrink-0" onClick={() => navigate("agents")} aria-label={t("common.back")}>
            <ArrowLeft className="flip-rtl size-4" aria-hidden />
          </Button>
          <IconChip icon={Icon} size="lg" className="rounded-xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-bold tracking-tight rtl:tracking-normal sm:text-2xl" dir="auto">{agent.name}</h1>
              <StatusBadge status={agent.status} />
              {/* Public share-page link — open /chat/<publicId> in a new tab, or copy its URL. */}
              <span className="flex items-center gap-1">
                <code dir="ltr" className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
                  {agent.publicId}
                </code>
                <Button asChild variant="ghost" size="icon" className="size-11 text-muted-foreground hover:text-foreground sm:size-9">
                  <a
                    href={`/chat/${agent.publicId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={t("agents.sharePage")}
                    aria-label={t("agents.sharePage")}
                  >
                    <ExternalLink className="size-3.5 flip-rtl" aria-hidden />
                  </a>
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 text-muted-foreground hover:text-foreground sm:size-9"
                  onClick={() => void copyShareLink()}
                  aria-label={t("agents.copyLink")}
                  title={t("agents.copyLink")}
                >
                  {linkCopied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
                </Button>
              </span>
            </div>
            {agent.description ? <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{agent.description}</p> : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {agent.status === "DRAFT" ? (
              <GatedButton allowed={canManage} busy={statusMut.isPending} label={t("agents.noPermission")} onClick={() => statusMut.mutate("publish")}>
                {statusMut.isPending ? <Spinner /> : <Rocket className="size-4" aria-hidden />}
                {t("agents.publish")}
              </GatedButton>
            ) : null}
            {/* FN-5 (audit r2): ACTIVE agents publish updates — a new version
                snapshot is taken only when the live config drifted from the
                last published snapshot. */}
            {agent.status === "ACTIVE" ? (
              <GatedButton allowed={canManage} busy={statusMut.isPending} variant="outline" label={t("agents.noPermission")} onClick={() => statusMut.mutate("publish")}>
                {statusMut.isPending ? <Spinner /> : <Rocket className="size-4" aria-hidden />}
                {t("agents.publishUpdate")}
              </GatedButton>
            ) : null}
            {agent.status === "ACTIVE" ? (
              <GatedButton allowed={canManage} busy={statusMut.isPending} variant="outline" label={t("agents.noPermission")} onClick={() => statusMut.mutate("pause")}>
                <Pause className="size-4" aria-hidden />
                {t("agents.menuPause")}
              </GatedButton>
            ) : null}
            {agent.status === "PAUSED" ? (
              <GatedButton allowed={canManage} busy={statusMut.isPending} variant="outline" label={t("agents.noPermission")} onClick={() => statusMut.mutate("resume")}>
                <Play className="size-4" aria-hidden />
                {t("agents.menuResume")}
              </GatedButton>
            ) : null}

            {canManage ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" className="size-11 sm:size-9" aria-label={t("common.actions")}>
                    <Ellipsis className="size-4" aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem disabled={statusMut.isPending} onSelect={() => statusMut.mutate("duplicate")}>
                    <Copy className="size-4" aria-hidden />
                    {t("agents.menuDuplicate")}
                  </DropdownMenuItem>
                  {agent.status !== "ARCHIVED" ? (
                    <DropdownMenuItem disabled={statusMut.isPending} onSelect={() => statusMut.mutate("archive")}>
                      <Archive className="size-4" aria-hidden />
                      {t("agents.menuArchive")}
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuSeparator />
                  {canDelete ? (
                    <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
                      <Trash2 className="size-4" aria-hidden />
                      {t("agents.menuDelete")}
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="outline" size="icon" disabled aria-label={t("common.actions")}>
                    <Ellipsis className="size-4" aria-hidden />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("agents.noPermission")}</TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
      </section>

      {/* Delete confirmation (header ⋯ menu) */}
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("agents.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("agents.deleteDesc", { name: agent.name })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className={destructiveDialogAction}
              disabled={removeMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                removeMut.mutate(agent.id);
              }}
            >
              {removeMut.isPending ? <Spinner /> : null}
              {t("agents.menuDelete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Unsaved-changes guard — a dirty tab form must be confirmed before it
          is unmounted by the tab switch (controlled Tabs: we only move the
          value once the user accepts). */}
      <AlertDialog open={pendingTab !== null} onOpenChange={(o) => { if (!o) setPendingTab(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("agents.unsavedTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("agents.unsavedDesc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("agents.unsavedStay")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const next = pendingTab;
                setPendingTab(null);
                if (next) setActiveTab(next);
              }}
            >
              {t("agents.unsavedLeave")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={requestTab} className="gap-4">
        <TabsList className="h-auto w-full flex-wrap justify-start gap-0.5">
          <TabsTrigger value="overview">{t("agents.tabOverview")}</TabsTrigger>
          <TabsTrigger value="playground">{t("agents.tabPlayground")}</TabsTrigger>
          <TabsTrigger value="knowledge">{t("agents.tabKnowledge")}</TabsTrigger>
          <TabsTrigger value="instructions">{t("agents.tabInstructions")}</TabsTrigger>
          <TabsTrigger value="actions">{t("agents.tabActions")}</TabsTrigger>
          <TabsTrigger value="channels">{t("agents.tabChannels")}</TabsTrigger>
          <TabsTrigger value="settings">{t("agents.tabSettings")}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="flex flex-col gap-3 outline-none">
          <OverviewTab agent={agent} stats={statsQ.data} loading={statsQ.isLoading} />
        </TabsContent>

        <TabsContent value="playground" className="outline-none">
          <Playground agentId={agent.id} agentName={agent.name} greeting={agent.greeting} />
        </TabsContent>

        <TabsContent value="knowledge" className="outline-none">
          <SourceManager agentId={agent.id} />
        </TabsContent>

        <TabsContent value="instructions" className="outline-none">
          <InstructionsTab agent={agent} canManage={canManage} invalidate={invalidateAgent} onDirtyChange={onInstructionsDirty} />
        </TabsContent>

        <TabsContent value="actions" className="outline-none">
          <ActionsTab agent={agent} canManage={canManage} invalidate={invalidateAgent} onDirtyChange={onActionsDirty} />
        </TabsContent>

        <TabsContent value="channels" className="outline-none">
          <ChannelsTab agent={agent} canManage={canManage} invalidate={invalidateAgent} onDirtyChange={onChannelsDirty} />
        </TabsContent>

        <TabsContent value="settings" className="outline-none">
          <SettingsTab agent={agent} canManage={canManage} canDelete={canDelete} invalidate={invalidateAgent} onDirtyChange={onSettingsDirty} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** Primary/outline button that is disabled with an explanatory tooltip when the role is insufficient. */
function GatedButton({
  allowed,
  busy,
  label,
  onClick,
  variant = "default",
  children,
}: {
  allowed: boolean;
  busy: boolean;
  label: string;
  onClick: () => void;
  variant?: "default" | "outline" | "secondary" | "ghost" | "destructive";
  children: React.ReactNode;
}) {
  const btn = (
    <Button size="sm" variant={variant} disabled={!allowed || busy} onClick={onClick}>
      {children}
    </Button>
  );
  if (allowed) return btn;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={-1} className="inline-block rounded-md">
          {btn}
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/* ─────────────────────────── Overview tab ─────────────────────────── */

function OverviewTab({
  agent,
  stats,
  loading,
}: {
  agent: AgentDTO;
  stats?: { conversations30d: number; messages30d: number; escalations30d: number; leads30d: number; appointments30d: number; coverage: number };
  loading: boolean;
}) {
  const { t, lang } = useI18n();
  const cov = Math.max(0, Math.min(1, typeof stats?.coverage === "number" ? (stats.coverage <= 1 ? stats.coverage : stats.coverage / 100) : 0));

  const actionChips = [
    agent.actions?.captureLead ? t("agents.actCaptureLead") : null,
    agent.actions?.appointmentBooking ? t("agents.actAppointment") : null,
    agent.actions?.escalateOnUnknown ? t("agents.actEscalate") : null,
  ].filter((x): x is string => Boolean(x));

  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <StatCard label={t("agents.statConversations")} value={fmtNumber(stats?.conversations30d ?? 0, lang)} icon={MessagesSquare} loading={loading} />
        <StatCard label={t("agents.statMessages")} value={fmtNumber(stats?.messages30d ?? 0, lang)} icon={MessageCircle} loading={loading} tone="primary" />
        <StatCard label={t("agents.statEscalations")} value={fmtNumber(stats?.escalations30d ?? 0, lang)} icon={UserRoundCog} loading={loading} tone="warning" />
        <StatCard label={t("agents.statLeads")} value={fmtNumber(stats?.leads30d ?? 0, lang)} icon={UserPlus} loading={loading} tone="success" />
        <StatCard label={t("nav.appointments")} value={fmtNumber(stats?.appointments30d ?? 0, lang)} icon={CalendarDays} loading={loading} />
      </div>

      <div className="rounded-xl border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">{t("agents.coverage")}</span>
          <span className="text-sm font-bold tabular-nums text-primary">{percent(cov)}</span>
        </div>
        <Progress value={cov * 100} className="mt-2 h-2" aria-label={t("agents.coverage")} />
        <p className="mt-1.5 text-xs text-muted-foreground">{t("agents.coverageHint", { percent: percent(cov) })}</p>
      </div>

      <SectionCard title={t("agents.cfgTitle")}>
        <div>
          <CfgRow label={t("agents.cfgPurpose")}>{t(`agents.purpose${agent.purpose}`)}</CfgRow>
          <CfgRow label={t("agents.cfgTone")}>{t(`agents.tone${agent.tone}`)}</CfgRow>
          <CfgRow label={t("agents.cfgLanguage")}>{agent.defaultLanguage === "en" ? t("agents.langEn") : t("agents.langAr")}</CfgRow>
          <CfgRow label={t("agents.cfgLength")}>{t(`agents.rl${agent.responseLength}`)}</CfgRow>
          <CfgRow label={t("agents.cfgActions")}>
            {actionChips.length > 0 ? (
              actionChips.map((chip) => (
                <Badge key={chip} variant="secondary" className="gap-1">
                  <Check className="size-3" aria-hidden />
                  {chip}
                </Badge>
              ))
            ) : (
              <span className="text-muted-foreground">{t("agents.cfgNoActions")}</span>
            )}
          </CfgRow>
        </div>
      </SectionCard>
    </>
  );
}

function CfgRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 [&:not(:last-child)]:border-b">
      <span className="text-sm text-muted-foreground">{label}</span>
      <div className="flex flex-wrap items-center justify-end gap-1.5 text-sm font-medium">{children}</div>
    </div>
  );
}

/* ───────────────────────── Instructions tab ───────────────────────── */

/** Last-saved snapshot of the instructions draft — the dirty flag compares against it. */
type InsBaseline = {
  instructions: string;
  escalationRules: string;
  tone: Tone;
  responseLength: ResponseLength;
  greeting: string;
  language: "ar" | "en";
};

function insBaselineOf(a: AgentDTO): InsBaseline {
  return {
    instructions: a.instructions ?? "",
    escalationRules: a.escalationRules ?? "",
    tone: a.tone,
    responseLength: a.responseLength,
    greeting: a.greeting ?? "",
    language: a.defaultLanguage === "en" ? "en" : "ar",
  };
}

function InstructionsTab({ agent, canManage, invalidate, onDirtyChange }: { agent: AgentDTO; canManage: boolean; invalidate: () => void; onDirtyChange?: (dirty: boolean) => void }) {
  const { t } = useI18n();

  const [instructions, setInstructions] = React.useState(agent.instructions ?? "");
  const [escalationRules, setEscalationRules] = React.useState(agent.escalationRules ?? "");
  const [tone, setTone] = React.useState<Tone>(agent.tone);
  const [responseLength, setResponseLength] = React.useState<ResponseLength>(agent.responseLength);
  const [greeting, setGreeting] = React.useState(agent.greeting ?? "");
  const [language, setLanguage] = React.useState<"ar" | "en">(agent.defaultLanguage === "en" ? "en" : "ar");
  const [baseline, setBaseline] = React.useState<InsBaseline>(() => insBaselineOf(agent));

  // Reseed ONLY when the agent id changes. Re-seeding on agent.updatedAt
  // (previously) wiped unsaved edits whenever any header action (publish/
  // pause/duplicate) refetched the agent mid-edit.
  const seededIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededIdRef.current === agent.id) return;
    seededIdRef.current = agent.id;
    const b = insBaselineOf(agent);
    setBaseline(b);
    setInstructions(b.instructions);
    setEscalationRules(b.escalationRules);
    setTone(b.tone);
    setResponseLength(b.responseLength);
    setGreeting(b.greeting);
    setLanguage(b.language);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- field-scoped by design: `agent` gets a new object identity on every background refetch; depending on it wholesale would clobber in-progress draft edits; re-sync only on field change
  }, [agent.id, agent.instructions, agent.escalationRules, agent.tone, agent.responseLength, agent.greeting, agent.defaultLanguage]);

  const saveMut = useMutation({
    mutationFn: () =>
      api.agents.update(agent.id, {
        instructions: instructions.trim() || null,
        escalationRules: escalationRules.trim() || null,
        tone,
        responseLength,
        greeting: greeting.trim() || null,
        defaultLanguage: language,
      }),
    onSuccess: () => {
      toast.success(t("agents.savedToast"));
      invalidate();
    },
    onError: (err) => {
      // Failed save restores the agent baseline so the form stays dirty
      // (unsaved edits must not be silently discarded).
      setBaseline(insBaselineOf(agent));
      toast.error(t("common.error"), { description: errorMessage(err) });
    },
  });

  // Dirty = draft differs from the last saved snapshot; reported up so the
  // parent can demand confirmation before a tab switch unmounts the form.
  const dirty =
    instructions !== baseline.instructions ||
    escalationRules !== baseline.escalationRules ||
    tone !== baseline.tone ||
    responseLength !== baseline.responseLength ||
    greeting !== baseline.greeting ||
    language !== baseline.language;

  React.useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const save = () => {
    setBaseline({ instructions, escalationRules, tone, responseLength, greeting, language });
    saveMut.mutate();
  };

  return (
    <SectionCard title={t("agents.insTitle")} subtitle={t("agents.insSub")}>
      <fieldset disabled={!canManage} className="flex flex-col gap-4 disabled:opacity-70">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ag-instructions">{t("agents.insInstructions")}</Label>
          <Textarea id="ag-instructions" rows={6} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder={t("agents.insInstructionsHint")} className="scroll-slim" />
          <p className="text-xs text-muted-foreground">{t("agents.insInstructionsHint")}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ag-escalation">{t("agents.insEscalation")}</Label>
          <Textarea id="ag-escalation" rows={3} value={escalationRules} onChange={(e) => setEscalationRules(e.target.value)} placeholder={t("agents.insEscalationHint")} className="scroll-slim" />
          <p className="text-xs text-muted-foreground">{t("agents.insEscalationHint")}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label>{t("agents.insTone")}</Label>
            <Select value={tone} onValueChange={(v) => setTone(v as Tone)}>
              <SelectTrigger aria-label={t("agents.insTone")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PROFESSIONAL">{t("agents.tonePROFESSIONAL")}</SelectItem>
                <SelectItem value="FRIENDLY">{t("agents.toneFRIENDLY")}</SelectItem>
                <SelectItem value="CONCISE">{t("agents.toneCONCISE")}</SelectItem>
                <SelectItem value="SAUDI">{t("agents.toneSAUDI")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{t("agents.insLength")}</Label>
            <RadioGroup value={responseLength} onValueChange={(v) => setResponseLength(v as ResponseLength)} className="flex flex-wrap gap-2">
              {(["CONCISE", "BALANCED", "DETAILED"] as ResponseLength[]).map((rl) => (
                <Label
                  key={rl}
                  htmlFor={`ins-rl-${rl}`}
                  className={cn("flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-medium transition", responseLength === rl ? "border-primary bg-primary/5" : "hover:border-primary/40")}
                >
                  <RadioGroupItem id={`ins-rl-${rl}`} value={rl} />
                  {t(`agents.rl${rl}`)}
                </Label>
              ))}
            </RadioGroup>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ag-greeting">{t("agents.insGreeting")}</Label>
          <Textarea id="ag-greeting" rows={2} value={greeting} onChange={(e) => setGreeting(e.target.value)} placeholder={t("agents.perGreetingPh")} className="scroll-slim" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>{t("agents.insLanguage")}</Label>
          <RadioGroup value={language} onValueChange={(v) => setLanguage(v as "ar" | "en")} className="flex flex-wrap gap-2">
            {(["ar", "en"] as const).map((l) => (
              <Label
                key={l}
                htmlFor={`ins-lang-${l}`}
                className={cn("flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition", language === l ? "border-primary bg-primary/5" : "hover:border-primary/40")}
              >
                <RadioGroupItem id={`ins-lang-${l}`} value={l} />
                {t(l === "ar" ? "agents.langAr" : "agents.langEn")}
              </Label>
            ))}
          </RadioGroup>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={save} disabled={!canManage || saveMut.isPending}>
            {saveMut.isPending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
          {!canManage ? <span className="text-xs text-muted-foreground">{t("agents.noPermission")}</span> : null}
        </div>
      </fieldset>
    </SectionCard>
  );
}

/* ─────────────────────────── Actions tab ──────────────────────────── */

/** Last-saved snapshot of the actions draft — custom actions compared in wire form. */
type ActBaseline = {
  captureLead: boolean;
  appointmentBooking: boolean;
  escalateOnUnknown: boolean;
  services: string;
  customActions: string;
};

function actBaselineOf(a: AgentDTO): ActBaseline {
  const ax = (a.actions ?? {}) as AgentActionsEx;
  return {
    captureLead: Boolean(ax.captureLead),
    appointmentBooking: Boolean(ax.appointmentBooking),
    escalateOnUnknown: ax.escalateOnUnknown !== false,
    services: JSON.stringify(ax.appointmentServices ?? []),
    customActions: JSON.stringify(draftsToWire(((ax.customActions ?? []).slice(0, MAX_CUSTOM_ACTIONS)).map(draftFromStored))),
  };
}

function ActionsTab({ agent, canManage, invalidate, onDirtyChange }: { agent: AgentDTO; canManage: boolean; invalidate: () => void; onDirtyChange?: (dirty: boolean) => void }) {
  const { t } = useI18n();

  const [captureLead, setCaptureLead] = React.useState(Boolean(agent.actions?.captureLead));
  const [appointmentBooking, setAppointmentBooking] = React.useState(Boolean(agent.actions?.appointmentBooking));
  const [escalateOnUnknown, setEscalateOnUnknown] = React.useState(agent.actions?.escalateOnUnknown !== false);
  const [services, setServices] = React.useState<string[]>(agent.actions?.appointmentServices ?? []);
  const [serviceInput, setServiceInput] = React.useState("");
  // Custom AI actions (Task 4-b) — drafts keep headers as rows and keywords as
  // raw comma text while typing; draftsToWire() converts on save.
  const [customActions, setCustomActions] = React.useState<CustomActionDraft[]>(() =>
    ((agent.actions as AgentActionsEx | undefined)?.customActions ?? []).slice(0, MAX_CUSTOM_ACTIONS).map(draftFromStored),
  );
  const [caErrors, setCaErrors] = React.useState<Record<string, CaFieldErrors>>({});
  const [openCaIds, setOpenCaIds] = React.useState<string[]>([]);
  const [baseline, setBaseline] = React.useState<ActBaseline>(() => actBaselineOf(agent));

  const seededActionsRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededActionsRef.current === agent.id) return;
    seededActionsRef.current = agent.id;
    setBaseline(actBaselineOf(agent));
    setCaptureLead(Boolean(agent.actions?.captureLead));
    setAppointmentBooking(Boolean(agent.actions?.appointmentBooking));
    setEscalateOnUnknown(agent.actions?.escalateOnUnknown !== false);
    setServices(agent.actions?.appointmentServices ?? []);
    setCustomActions(((agent.actions as AgentActionsEx | undefined)?.customActions ?? []).slice(0, MAX_CUSTOM_ACTIONS).map(draftFromStored));
    setCaErrors({});
    setOpenCaIds([]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- field-scoped by design: `agent` gets a new object identity on every background refetch; depending on it wholesale would clobber in-progress draft edits; re-sync only on field change
  }, [agent.id, agent.actions]);

  const saveMut = useMutation({
    mutationFn: (actions: AgentActionsEx) => api.agents.update(agent.id, { actions }),
    onSuccess: () => {
      toast.success(t("agents.savedToast"));
      invalidate();
      setCaErrors({});
    },
    onError: (err) => {
      // Failed save restores the agent baseline so the form stays dirty.
      setBaseline(actBaselineOf(agent));
      toast.error(t("common.error"), { description: errorMessage(err) });
    },
  });

  // Dirty = draft differs from the last saved snapshot; reported up so the
  // parent can demand confirmation before a tab switch unmounts the form.
  const dirty =
    captureLead !== baseline.captureLead ||
    appointmentBooking !== baseline.appointmentBooking ||
    escalateOnUnknown !== baseline.escalateOnUnknown ||
    JSON.stringify(services) !== baseline.services ||
    JSON.stringify(draftsToWire(customActions)) !== baseline.customActions;

  React.useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const save = () => {
    const errs = validateDrafts(customActions);
    setCaErrors(errs);
    const errIds = Object.keys(errs);
    if (errIds.length) {
      setOpenCaIds((prev) => Array.from(new Set([...prev, ...errIds]))); // surface the broken cards
      toast.error(t("common.error"), { description: t("wactions.caFixErrors") });
      return;
    }
    setBaseline({
      captureLead,
      appointmentBooking,
      escalateOnUnknown,
      services: JSON.stringify(services),
      customActions: JSON.stringify(draftsToWire(customActions)),
    });
    saveMut.mutate({
      captureLead,
      appointmentBooking,
      appointmentServices: appointmentBooking ? services : [],
      escalateOnUnknown,
      customActions: draftsToWire(customActions),
    });
  };

  const addCa = () => {
    if (customActions.length >= MAX_CUSTOM_ACTIONS) return;
    const d = newCustomActionDraft();
    setCustomActions((prev) => [...prev, d]);
    setOpenCaIds((prev) => [...prev, d.id]); // new cards start expanded, ready to fill
  };
  const removeCa = (id: string) => {
    setCustomActions((prev) => prev.filter((d) => d.id !== id));
    setOpenCaIds((prev) => prev.filter((x) => x !== id));
    setCaErrors((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };
  const toggleCa = (id: string) =>
    setOpenCaIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  // Any edit clears the card's stale errors — the next save re-validates.
  const updateCa = (id: string, patch: Partial<CustomActionDraft>) => {
    setCustomActions((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
    setCaErrors((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const addService = () => {
    const s = serviceInput.trim();
    if (!s || services.includes(s)) {
      setServiceInput("");
      return;
    }
    setServices((prev) => [...prev, s]);
    setServiceInput("");
  };

  return (
    <SectionCard title={t("agents.actTitle")} subtitle={t("agents.actSub")}>
      <div className="flex flex-col gap-3">
        <fieldset disabled={!canManage} className="flex flex-col gap-3 disabled:opacity-70">
          <ActionRow
            checked={captureLead}
            onCheckedChange={setCaptureLead}
            title={t("agents.actCaptureLeadTitle")}
            desc={t("agents.actCaptureLeadDesc")}
          />
          <ActionRow
            checked={appointmentBooking}
            onCheckedChange={setAppointmentBooking}
            title={t("agents.actAppointmentTitle")}
            desc={t("agents.actAppointmentDesc")}
          />
          {appointmentBooking ? (
            <div className="flex flex-col gap-2 rounded-xl border p-4">
              <Label htmlFor="ag-services">{t("agents.actServices")}</Label>
              <Input
                id="ag-services"
                value={serviceInput}
                onChange={(e) => setServiceInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addService();
                  }
                }}
                placeholder={t("agents.actServicesPh")}
              />
              {services.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {services.map((s) => (
                    <Badge key={s} variant="secondary" className="gap-1 py-1 ps-2.5">
                      {s}
                      <button
                        type="button"
                        onClick={() => setServices((prev) => prev.filter((x) => x !== s))}
                        className="text-muted-foreground transition-colors hover:text-destructive"
                        aria-label={`${t("common.remove")}: ${s}`}
                      >
                        ×
                      </button>
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          <ActionRow
            checked={escalateOnUnknown}
            onCheckedChange={setEscalateOnUnknown}
            title={t("agents.actEscalateTitle")}
            desc={t("agents.actEscalateDesc")}
          />
        </fieldset>

        {/* Custom AI actions — the card header/trigger stays outside any
            fieldset so view-only roles can still expand and read; the fields
            are gated by their own fieldset inside CustomActionCard. */}
        <div className="rounded-xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold">{t("wactions.caTitle")}</div>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("wactions.caSub")}</p>
            </div>
            <Badge variant="secondary" className="shrink-0 tabular-nums">
              {customActions.length}/{MAX_CUSTOM_ACTIONS}
            </Badge>
          </div>

          {customActions.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">{t("wactions.caEmpty")}</p>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              {customActions.map((d) => (
                <CustomActionCard
                  key={d.id}
                  draft={d}
                  errors={caErrors[d.id]}
                  open={openCaIds.includes(d.id)}
                  canManage={canManage}
                  onToggle={() => toggleCa(d.id)}
                  onRemove={() => removeCa(d.id)}
                  onUpdate={(patch) => updateCa(d.id, patch)}
                />
              ))}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addCa}
              disabled={!canManage || customActions.length >= MAX_CUSTOM_ACTIONS}
            >
              <Plus className="size-4" aria-hidden />
              {t("wactions.caAdd")}
            </Button>
            {customActions.length >= MAX_CUSTOM_ACTIONS ? (
              <span className="text-xs text-muted-foreground">{t("wactions.caMaxReached")}</span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button onClick={save} disabled={!canManage || saveMut.isPending}>
            {saveMut.isPending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
          {!canManage ? <span className="text-xs text-muted-foreground">{t("agents.noPermission")}</span> : null}
        </div>
      </div>
    </SectionCard>
  );
}

function ActionRow({ checked, onCheckedChange, title, desc }: { checked: boolean; onCheckedChange: (v: boolean) => void; title: string; desc: string }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border p-4">
      <div className="min-w-0">
        <div className="text-sm font-semibold">{title}</div>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{desc}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} aria-label={title} className="mt-0.5 shrink-0" />
    </div>
  );
}

/** Inline validation error under an editor field — `k` is a wactions.* dict key. */
function FieldError({ k }: { k?: string }) {
  const { t } = useI18n();
  if (!k) return null;
  return (
    <p className="text-xs text-destructive" role="alert">
      {t(k)}
    </p>
  );
}

/** One custom AI action card — collapsed header row + expandable editor body. */
function CustomActionCard({
  draft,
  errors,
  open,
  canManage,
  onToggle,
  onRemove,
  onUpdate,
}: {
  draft: CustomActionDraft;
  errors?: CaFieldErrors;
  open: boolean;
  canManage: boolean;
  onToggle: () => void;
  onRemove: () => void;
  onUpdate: (patch: Partial<CustomActionDraft>) => void;
}) {
  const { t } = useI18n();
  const hasErrors = Boolean(errors && Object.keys(errors).length);
  const name = draft.name.trim();

  const updateHeaderRow = (i: number, patch: Partial<{ key: string; value: string }>) =>
    onUpdate({ headerRows: draft.headerRows.map((h, j) => (j === i ? { ...h, ...patch } : h)) });
  const removeHeaderRow = (i: number) => onUpdate({ headerRows: draft.headerRows.filter((_, j) => j !== i) });
  const addHeaderRow = () => {
    if (draft.headerRows.length >= MAX_HEADER_ROWS) return;
    onUpdate({ headerRows: [...draft.headerRows, { _id: newRowId(), key: "", value: "" }] });
  };

  return (
    <Collapsible open={open} onOpenChange={onToggle} className="rounded-lg border bg-background">
      <div className="flex items-center gap-1 p-1.5">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-2 text-start transition-colors hover:bg-muted/60"
            aria-label={t("wactions.caToggle")}
          >
            <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
            <span className="truncate text-sm font-medium">{name || t("wactions.caUnnamed")}</span>
            <Badge variant="outline" className="shrink-0 font-mono text-3xs">
              {draft.method}
            </Badge>
            {hasErrors ? <span className="ms-auto size-2 shrink-0 rounded-full bg-destructive" aria-hidden /> : null}
          </button>
        </CollapsibleTrigger>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 text-muted-foreground hover:text-destructive sm:size-9"
          onClick={onRemove}
          disabled={!canManage}
          aria-label={t("wactions.caDelete")}
        >
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </div>
      <CollapsibleContent>
        <fieldset disabled={!canManage} className="flex flex-col gap-4 border-t p-4 disabled:opacity-70">
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`ca-name-${draft.id}`}>{t("wactions.caName")}</Label>
              <Input
                id={`ca-name-${draft.id}`}
                value={draft.name}
                maxLength={60}
                onChange={(e) => onUpdate({ name: e.target.value })}
                placeholder={t("wactions.caNamePh")}
                aria-invalid={Boolean(errors?.name)}
              />
              <FieldError k={errors?.name} />
            </div>
            <div className="flex flex-col gap-1.5 sm:w-32">
              <Label htmlFor={`ca-method-${draft.id}`}>{t("wactions.caMethod")}</Label>
              <Select value={draft.method} onValueChange={(v) => onUpdate({ method: v === "POST" ? "POST" : "GET" })}>
                <SelectTrigger id={`ca-method-${draft.id}`} aria-label={t("wactions.caMethod")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="GET">GET</SelectItem>
                  <SelectItem value="POST">POST</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`ca-desc-${draft.id}`}>{t("wactions.caDesc")}</Label>
            <Textarea
              id={`ca-desc-${draft.id}`}
              rows={2}
              value={draft.description}
              maxLength={200}
              onChange={(e) => onUpdate({ description: e.target.value })}
              placeholder={t("wactions.caDescPh")}
              className="scroll-slim"
              aria-invalid={Boolean(errors?.desc)}
            />
            <FieldError k={errors?.desc} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`ca-url-${draft.id}`}>{t("wactions.caUrl")}</Label>
            <Input
              id={`ca-url-${draft.id}`}
              dir="ltr"
              value={draft.url}
              maxLength={500}
              onChange={(e) => onUpdate({ url: e.target.value })}
              placeholder={t("wactions.caUrlPh")}
              className="font-mono text-xs"
              aria-invalid={Boolean(errors?.url)}
            />
            <p className="text-xs text-muted-foreground">{t("wactions.caUrlHint")}</p>
            <FieldError k={errors?.url} />
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>{t("wactions.caHeaders")}</Label>
              <span className="text-xs text-muted-foreground">{t("wactions.caHeadersHint")}</span>
            </div>
            {draft.headerRows.map((h, i) => (
              <div key={h._id} className="flex flex-col gap-1">
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
                  <Input
                    dir="ltr"
                    value={h.key}
                    maxLength={50}
                    onChange={(e) => updateHeaderRow(i, { key: e.target.value })}
                    placeholder={t("wactions.caHeaderKeyPh")}
                    className="font-mono text-xs"
                    aria-invalid={Boolean(errors?.headers?.[i] === "key")}
                  />
                  <Input
                    dir="ltr"
                    value={h.value}
                    maxLength={200}
                    onChange={(e) => updateHeaderRow(i, { value: e.target.value })}
                    placeholder={t("wactions.caHeaderValuePh")}
                    className="font-mono text-xs"
                    aria-invalid={Boolean(errors?.headers?.[i] === "value")}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0 text-muted-foreground hover:text-destructive sm:size-9"
                    onClick={() => removeHeaderRow(i)}
                    aria-label={t("wactions.caRemoveHeader")}
                  >
                    <X className="size-4" aria-hidden />
                  </Button>
                </div>
                {errors?.headers?.[i] ? <FieldError k={errors.headers[i] === "key" ? "wactions.errHeaderKey" : "wactions.errHeaderValue"} /> : null}
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={addHeaderRow} disabled={draft.headerRows.length >= MAX_HEADER_ROWS}>
              <Plus className="size-4" aria-hidden />
              {t("wactions.caAddHeader")}
            </Button>
          </div>
          {draft.method === "POST" ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`ca-body-${draft.id}`}>{t("wactions.caBody")}</Label>
              <Textarea
                id={`ca-body-${draft.id}`}
                dir="ltr"
                rows={3}
                value={draft.body}
                maxLength={1000}
                onChange={(e) => onUpdate({ body: e.target.value })}
                placeholder={t("wactions.caBodyPh")}
                className="scroll-slim font-mono text-xs"
                aria-invalid={Boolean(errors?.body)}
              />
              <p className="text-xs text-muted-foreground">{t("wactions.caBodyHint")}</p>
              <FieldError k={errors?.body} />
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`ca-kw-${draft.id}`}>{t("wactions.caKeywords")}</Label>
            <Input
              id={`ca-kw-${draft.id}`}
              value={draft.keywordsRaw}
              onChange={(e) => onUpdate({ keywordsRaw: e.target.value })}
              placeholder={t("wactions.caKeywordsPh")}
              aria-invalid={Boolean(errors?.keywords)}
            />
            <p className="text-xs text-muted-foreground">{t("wactions.caKeywordsHint")}</p>
            <FieldError k={errors?.keywords} />
          </div>
        </fieldset>
      </CollapsibleContent>
    </Collapsible>
  );
}

/* ─────────────────────────── Channels tab ─────────────────────────── */

/** Last-saved snapshot of the widget-config draft — the dirty flag compares against it. */
type ChBaseline = {
  color: string;
  position: "start" | "end";
  welcomeMessage: string;
  displayName: string;
  prompts: string;
  showBranding: boolean;
  delayRaw: string;
  hideBranding: boolean;
  avatarInitial: string;
};

function widgetBaselineOf(a: AgentDTO): ChBaseline {
  const wc = (a.widgetConfig ?? {}) as WidgetConfigEx;
  return {
    color: wc.color ?? WIDGET_COLORS[0],
    position: wc.position ?? "end",
    welcomeMessage: wc.welcomeMessage ?? "",
    displayName: wc.displayName ?? "",
    prompts: JSON.stringify(wc.suggestedPrompts?.length ? wc.suggestedPrompts.slice(0, MAX_PROMPTS) : [""]),
    showBranding: wc.showBranding ?? true,
    delayRaw: String(wc.delay ?? 0),
    hideBranding: Boolean(wc.hideBranding),
    avatarInitial: wc.avatarInitial ?? "",
  };
}

function ChannelsTab({ agent, canManage, invalidate, onDirtyChange }: { agent: AgentDTO; canManage: boolean; invalidate: () => void; onDirtyChange?: (dirty: boolean) => void }) {
  const { t } = useI18n();

  const [color, setColor] = React.useState(agent.widgetConfig?.color ?? WIDGET_COLORS[0]);
  const [position, setPosition] = React.useState<"start" | "end">(agent.widgetConfig?.position ?? "end");
  const [welcomeMessage, setWelcomeMessage] = React.useState(agent.widgetConfig?.welcomeMessage ?? "");
  const [displayName, setDisplayName] = React.useState(agent.widgetConfig?.displayName ?? "");
  // Prompt starters always render at least one (possibly blank) row — blank rows
  // are dropped on save. Branding is on by default when absent.
  const [prompts, setPrompts] = React.useState<{ id: string; value: string }[]>(
    agent.widgetConfig?.suggestedPrompts?.length ? withIds(agent.widgetConfig.suggestedPrompts.slice(0, MAX_PROMPTS)) : withIds([""]),
  );
  const [showBranding, setShowBranding] = React.useState(agent.widgetConfig?.showBranding ?? true);
  // Task 4-b — auto-open delay (0 = off), white-label v2 and the bubble letter.
  const [delayRaw, setDelayRaw] = React.useState(String((agent.widgetConfig as WidgetConfigEx).delay ?? 0));
  const [delayError, setDelayError] = React.useState(false);
  const [hideBranding, setHideBranding] = React.useState(Boolean((agent.widgetConfig as WidgetConfigEx).hideBranding));
  const [avatarInitial, setAvatarInitial] = React.useState((agent.widgetConfig as WidgetConfigEx).avatarInitial ?? "");
  const [origin, setOrigin] = React.useState("");
  const [copied, setCopied] = React.useState(false);
  const copyTimerRef = React.useRef<number | null>(null);
  const [baseline, setBaseline] = React.useState<ChBaseline>(() => widgetBaselineOf(agent));

  // Allowed-origin allowlist (widget hotlinking gate). Server semantics: an
  // empty list = allow every site; otherwise only listed hosts may embed.
  const [origins, setOrigins] = React.useState<{ id: string; value: string }[]>(() => withIds(agent.allowedOrigins ?? []));
  const [originsBaseline, setOriginsBaseline] = React.useState<string[]>(agent.allowedOrigins ?? []);
  const [originErrors, setOriginErrors] = React.useState<Record<number, boolean>>({});
  const seededOriginsRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededOriginsRef.current === agent.id) return;
    seededOriginsRef.current = agent.id;
    setOrigins(withIds(agent.allowedOrigins ?? []));
    setOriginsBaseline(agent.allowedOrigins ?? []);
  }, [agent.id, agent.allowedOrigins]);

  const originsDirty = JSON.stringify(origins.map((o) => o.value)) !== JSON.stringify(originsBaseline);

  const originsMut = useMutation({
    mutationFn: (list: string[]) => api.agents.update(agent.id, { allowedOrigins: list }),
    onSuccess: (_d, list) => {
      setOrigins(withIds(list));
      setOriginsBaseline(list);
      setOriginErrors({});
      toast.success(t("agents.savedToast"));
      invalidate();
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  // Strip scheme + path so "https://www.example.com/page" normalizes to what
  // the server-side origin check compares (host[:port]); then validate shape.
  const normalizeOriginInput = (raw: string) =>
    raw
      .trim()
      .replace(/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//, "")
      .replace(/\/.*/, "")
      .toLowerCase();
  const ORIGIN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:\d{1,5})?$/;

  const saveOrigins = () => {
    const cleaned: string[] = [];
    const errs: Record<number, boolean> = {};
    origins.forEach(({ value: raw }, i) => {
      const host = normalizeOriginInput(raw);
      if (!raw.trim()) return; // silently drop blank rows, like prompt starters
      if (!ORIGIN_RE.test(host)) {
        errs[i] = true;
        return;
      }
      if (!cleaned.includes(host)) cleaned.push(host);
    });
    setOriginErrors(errs);
    if (Object.keys(errs).length > 0) return;
    originsMut.mutate(cleaned);
  };

  const seededWidgetRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededWidgetRef.current === agent.id) return;
    seededWidgetRef.current = agent.id;
    setBaseline(widgetBaselineOf(agent));
    setColor(agent.widgetConfig?.color ?? WIDGET_COLORS[0]);
    setPosition(agent.widgetConfig?.position ?? "end");
    setWelcomeMessage(agent.widgetConfig?.welcomeMessage ?? "");
    setDisplayName(agent.widgetConfig?.displayName ?? "");
    setPrompts(agent.widgetConfig?.suggestedPrompts?.length ? withIds(agent.widgetConfig.suggestedPrompts.slice(0, MAX_PROMPTS)) : withIds([""]));
    setShowBranding(agent.widgetConfig?.showBranding ?? true);
    setDelayRaw(String((agent.widgetConfig as WidgetConfigEx).delay ?? 0));
    setDelayError(false);
    setHideBranding(Boolean((agent.widgetConfig as WidgetConfigEx).hideBranding));
    setAvatarInitial((agent.widgetConfig as WidgetConfigEx).avatarInitial ?? "");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- field-scoped by design: `agent` gets a new object identity on every background refetch; depending on it wholesale would clobber in-progress draft edits; re-sync only on field change
  }, [agent.id, agent.widgetConfig]);

  React.useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  // Clear the "copied" timeout on unmount so it never fires on a dead component.
  React.useEffect(
    () => () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const saveMut = useMutation({
    mutationFn: (cfg: WidgetConfigEx) => api.agents.update(agent.id, { widgetConfig: cfg }),
    onSuccess: () => {
      toast.success(t("agents.savedToast"));
      invalidate();
    },
    onError: (err) => {
      // Failed save restores the agent baseline so the form stays dirty.
      setBaseline(widgetBaselineOf(agent));
      toast.error(t("common.error"), { description: errorMessage(err) });
    },
  });

  // Dirty = draft differs from the last saved snapshot; reported up so the
  // parent can demand confirmation before a tab switch unmounts the form.
  // The origins editor shares the tab: its own baseline participates too.
  const dirty =
    color !== baseline.color ||
    position !== baseline.position ||
    welcomeMessage !== baseline.welcomeMessage ||
    displayName !== baseline.displayName ||
    JSON.stringify(prompts.map((p) => p.value)) !== baseline.prompts ||
    showBranding !== baseline.showBranding ||
    delayRaw !== baseline.delayRaw ||
    hideBranding !== baseline.hideBranding ||
    avatarInitial !== baseline.avatarInitial ||
    originsDirty;

  React.useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const updatePrompt = (i: number, v: string) => setPrompts((prev) => prev.map((p, j) => (j === i ? { ...p, value: v } : p)));
  const removePrompt = (i: number) => setPrompts((prev) => (prev.length <= 1 ? withIds([""]) : prev.filter((_, j) => j !== i)));
  const addPrompt = () => setPrompts((prev) => (prev.length >= MAX_PROMPTS ? prev : [...prev, { id: newRowId(), value: "" }]));

  const snippet = `<script src="${origin}/widget.js" data-agent="${agent.publicId}" defer></script>`;

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      toast.success(t("common.copied"));
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error(t("common.error"), { description: t("agents.clipboardFail") });
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard title={t("agents.chTitle")} subtitle={t("agents.chSub")}>
        <fieldset disabled={!canManage} className="flex flex-col gap-4 disabled:opacity-70">
          <div className="flex flex-col gap-1.5">
            <Label>{t("agents.chColor")}</Label>
            <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={t("agents.chColor")}>
              {WIDGET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={color === c}
                  aria-label={`${t("agents.chColor")} ${c}`}
                  onClick={() => setColor(c)}
                  className={cn("size-9 rounded-full border border-foreground/10 transition", color === c ? "ring-2 ring-primary" : "hover:scale-105")}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{t("agents.chPosition")}</Label>
            <RadioGroup value={position} onValueChange={(v) => setPosition(v as "start" | "end")} className="grid grid-cols-2 gap-2">
              {(["start", "end"] as const).map((p) => (
                <Label
                  key={p}
                  htmlFor={`ch-pos-${p}`}
                  className={cn("flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm font-medium transition", position === p ? "border-primary bg-primary/5" : "hover:border-primary/40")}
                >
                  <RadioGroupItem id={`ch-pos-${p}`} value={p} />
                  {t(p === "start" ? "agents.chPosStart" : "agents.chPosEnd")}
                </Label>
              ))}
            </RadioGroup>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ch-welcome">{t("agents.chWelcome")}</Label>
            <Input id="ch-welcome" value={welcomeMessage} onChange={(e) => setWelcomeMessage(e.target.value)} placeholder={t("agents.chWelcomePh")} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ch-display">{t("agents.chDisplayName")}</Label>
            <Input id="ch-display" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t("agents.chDisplayNamePh")} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ch-prompt-0">{t("widgetCfg.promptsTitle")}</Label>
            <p className="text-xs text-muted-foreground">{t("widgetCfg.promptsSub")}</p>
            <div className="flex flex-col gap-2" role="list" aria-label={t("widgetCfg.promptsTitle")}>
              {prompts.map((p, i) => (
                <div key={p.id} role="listitem" className="flex items-center gap-2">
                  <Input
                    id={`ch-prompt-${i}`}
                    value={p.value}
                    onChange={(e) => updatePrompt(i, e.target.value)}
                    placeholder={t("widgetCfg.promptsPh")}
                    maxLength={120}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0 text-muted-foreground hover:text-destructive sm:size-9"
                    disabled={prompts.length <= 1}
                    onClick={() => removePrompt(i)}
                    aria-label={t("common.remove")}
                  >
                    <X className="size-4" aria-hidden />
                  </Button>
                </div>
              ))}
            </div>
            <Button type="button" variant="outline" size="sm" onClick={addPrompt} disabled={prompts.length >= MAX_PROMPTS}>
              <Plus className="size-4" aria-hidden />
              {t("widgetCfg.addPrompt")}
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ch-delay">{t("wactions.delay")}</Label>
              <Input
                id="ch-delay"
                type="number"
                min={0}
                max={60}
                step={1}
                inputMode="numeric"
                dir="ltr"
                value={delayRaw}
                onChange={(e) => {
                  setDelayRaw(e.target.value);
                  setDelayError(false);
                }}
                aria-invalid={delayError}
              />
              {delayError ? (
                <p className="text-xs text-destructive" role="alert">{t("wactions.delayInvalid")}</p>
              ) : (
                <p className="text-xs text-muted-foreground">{t("wactions.delayHint")}</p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ch-avatar-initial">{t("wactions.avatarInitial")}</Label>
              <Input
                id="ch-avatar-initial"
                value={avatarInitial}
                maxLength={2}
                onChange={(e) => setAvatarInitial(e.target.value)}
                placeholder={t("wactions.avatarInitialPh")}
              />
              <p className="text-xs text-muted-foreground">{t("wactions.avatarInitialHint")}</p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border p-4">
            <Label htmlFor="ch-branding" className="text-sm font-semibold">{t("widgetCfg.branding")}</Label>
            <Switch id="ch-branding" checked={showBranding} onCheckedChange={setShowBranding} className="shrink-0" />
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border p-4">
            <div className="min-w-0">
              <Label htmlFor="ch-hide-branding" className="text-sm font-semibold">{t("wactions.hideBranding")}</Label>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("wactions.hideBrandingHint")}</p>
            </div>
            <Switch id="ch-hide-branding" checked={hideBranding} onCheckedChange={setHideBranding} className="shrink-0" />
          </div>
          <Button
            onClick={() => {
              // Blank/whitespace rows are dropped, trimmed and capped at 4; the
              // rest of widgetConfig (color/position/welcome/displayName) is
              // merged as before so nothing previously saved is lost.
              const suggestedPrompts = prompts.map((p) => p.value.trim()).filter(Boolean).slice(0, MAX_PROMPTS);
              const delay = parseDelaySeconds(delayRaw);
              if (delay === null) {
                setDelayError(true);
                return;
              }
              setDelayError(false);
              // Surrogate-safe trim to ≤2 characters. Empty string is sent
              // deliberately — the PATCH merge is spread-based, so "" is the
              // only way to clear a previously saved initial ("" = derived
              // from displayName inside the widget).
              const avInitial = Array.from(avatarInitial.trim()).slice(0, 2).join("");
              const cfg: WidgetConfigEx = {
                ...(agent.widgetConfig as WidgetConfigEx),
                color,
                position,
                welcomeMessage,
                displayName,
                suggestedPrompts,
                showBranding,
                delay,
                hideBranding,
                avatarInitial: avInitial,
              };
              // Snapshot the raw form (pre-normalization) so the dirty flag goes
              // quiet right away; a failed save restores the agent baseline.
              setBaseline({ color, position, welcomeMessage, displayName, prompts: JSON.stringify(prompts.map((p) => p.value)), showBranding, delayRaw, hideBranding, avatarInitial });
              saveMut.mutate(cfg);
            }}
            disabled={!canManage || saveMut.isPending}
          >
            {saveMut.isPending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </fieldset>
      </SectionCard>

      <SectionCard
        title={t("agents.chEmbed")}
        actions={
          <Button variant="outline" size="sm" onClick={() => void copySnippet()}>
            <Copy className="size-4" aria-hidden />
            {copied ? t("common.copied") : t("agents.chCopy")}
          </Button>
        }
      >
        <pre dir="ltr" className="scroll-slim overflow-x-auto rounded-lg bg-muted p-3 text-start text-xs leading-relaxed">
          <code>{snippet}</code>
        </pre>
        <p className="mt-2 text-xs text-muted-foreground">{t("agents.chEmbedNote")}</p>
      </SectionCard>

      <SectionCard title={t("agents.originsTitle")} subtitle={t("agents.originsSub")}>
        <fieldset disabled={!canManage} className="flex flex-col gap-3 disabled:opacity-70">
          {origins.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t("agents.originsAll")}</p>
          ) : null}
          <div className="flex flex-col gap-2">
            {origins.map((o, i) => (
              <div key={o.id} className="flex items-center gap-2">
                <Input
                  value={o.value}
                  onChange={(e) => {
                    setOrigins((prev) => prev.map((p, j) => (j === i ? { ...p, value: e.target.value } : p)));
                    if (originErrors[i]) setOriginErrors((prev) => ({ ...prev, [i]: false }));
                  }}
                  dir="ltr"
                  placeholder={t("agents.originsPh")}
                  aria-invalid={!!originErrors[i]}
                  aria-label={`${t("agents.originsTitle")} ${i + 1}`}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 shrink-0 text-muted-foreground hover:text-destructive sm:size-9"
                  onClick={() => setOrigins((prev) => prev.filter((_, j) => j !== i))}
                  aria-label={t("common.remove")}
                >
                  <X className="size-4" aria-hidden />
                </Button>
              </div>
            ))}
            {origins.map((o, i) =>
              originErrors[i] ? (
                <p key={`err-${i}`} className="text-xs text-destructive" role="alert">{t("agents.originsInvalid")}</p>
              ) : null,
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={origins.length >= 20}
              onClick={() => setOrigins((prev) => [...prev, { id: newRowId(), value: "" }])}
            >
              <Plus className="size-4" aria-hidden />
              {t("agents.originsAdd")}
            </Button>
            <Button onClick={saveOrigins} disabled={!canManage || originsMut.isPending || (!originsDirty && origins.length > 0)}>
              {originsMut.isPending ? <Spinner /> : null}
              {t("common.save")}
            </Button>
          </div>
        </fieldset>
      </SectionCard>
    </div>
  );
}

/* ─────────────────────────── Settings tab ─────────────────────────── */

/** Last-saved snapshot of the settings draft — the dirty flag compares against it. */
type SetBaseline = {
  name: string;
  description: string;
  purpose: AgentPurpose;
  limitRaw: string;
};

function metaBaselineOf(a: AgentDTO): SetBaseline {
  return {
    name: a.name,
    description: a.description ?? "",
    purpose: a.purpose,
    limitRaw: a.usageLimitMessages != null ? String(a.usageLimitMessages) : "",
  };
}

function SettingsTab({ agent, canManage, canDelete, invalidate, onDirtyChange }: { agent: AgentDTO; canManage: boolean; canDelete: boolean; invalidate: () => void; onDirtyChange?: (dirty: boolean) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const navigate = useApp((s) => s.navigate);

  const [name, setName] = React.useState(agent.name);
  const [description, setDescription] = React.useState(agent.description ?? "");
  const [purpose, setPurpose] = React.useState<AgentPurpose>(agent.purpose);
  const [limitRaw, setLimitRaw] = React.useState(agent.usageLimitMessages != null ? String(agent.usageLimitMessages) : "");
  const [limitError, setLimitError] = React.useState(false);
  const [baseline, setBaseline] = React.useState<SetBaseline>(() => metaBaselineOf(agent));

  const seededMetaRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededMetaRef.current === agent.id) return;
    seededMetaRef.current = agent.id;
    setBaseline(metaBaselineOf(agent));
    setName(agent.name);
    setDescription(agent.description ?? "");
    setPurpose(agent.purpose);
    setLimitRaw(agent.usageLimitMessages != null ? String(agent.usageLimitMessages) : "");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- field-scoped by design: `agent` gets a new object identity on every background refetch; depending on it wholesale would clobber in-progress draft edits; re-sync only on field change
  }, [agent.id, agent.name, agent.description, agent.purpose, agent.usageLimitMessages]);

  const saveMut = useMutation({
    mutationFn: () =>
      api.agents.update(agent.id, {
        name: name.trim(),
        description: description.trim() || null,
        purpose,
        // null explicitly clears the limit — sending undefined would leave the
        // stored value untouched (the API PATCH ignores missing fields).
        usageLimitMessages: limitRaw.trim() === "" ? null : Math.floor(Number(limitRaw)),
      }),
    onSuccess: () => {
      toast.success(t("agents.savedToast"));
      invalidate();
      qc.invalidateQueries({ queryKey: ["agents"] });
    },
    onError: (err) => {
      // Failed save restores the agent baseline so the form stays dirty.
      setBaseline(metaBaselineOf(agent));
      toast.error(t("common.error"), { description: errorMessage(err) });
    },
  });

  // Dirty = draft differs from the last saved snapshot; reported up so the
  // parent can demand confirmation before a tab switch unmounts the form.
  const dirty =
    name !== baseline.name ||
    description !== baseline.description ||
    purpose !== baseline.purpose ||
    limitRaw !== baseline.limitRaw;

  React.useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const save = () => {
    const trimmed = limitRaw.trim();
    if (trimmed !== "") {
      const n = Number(trimmed);
      // Product range: 100–100000 (or empty = unlimited). NaN/0/negatives
      // previously slipped through as null (unlimited) — now surfaced inline.
      if (!Number.isFinite(n) || !Number.isInteger(n) || n < 100 || n > 100000) {
        setLimitError(true);
        return;
      }
    }
    setLimitError(false);
    setBaseline({ name, description, purpose, limitRaw });
    saveMut.mutate();
  };

  const removeMut = useMutation({
    mutationFn: () => api.agents.remove(agent.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agents"] });
      toast.success(t("agents.deletedToast"));
      navigate("agents");
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  return (
    <div className="flex flex-col gap-4">
      <SectionCard title={t("agents.setTitle")} subtitle={t("agents.setSub")}>
        <fieldset disabled={!canManage} className="flex flex-col gap-4 disabled:opacity-70">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="set-name">{t("agents.setName")}</Label>
              <Input id="set-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{t("agents.setPurpose")}</Label>
              <Select value={purpose} onValueChange={(v) => setPurpose(v as AgentPurpose)}>
                <SelectTrigger aria-label={t("agents.setPurpose")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SUPPORT">{t("agents.purposeSUPPORT")}</SelectItem>
                  <SelectItem value="SALES">{t("agents.purposeSALES")}</SelectItem>
                  <SelectItem value="APPOINTMENTS">{t("agents.purposeAPPOINTMENTS")}</SelectItem>
                  <SelectItem value="GENERAL">{t("agents.purposeGENERAL")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="set-desc">{t("agents.setDesc")}</Label>
            <Textarea id="set-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("agents.bizDescPh")} className="scroll-slim" />
          </div>
          <div className="flex flex-col gap-1.5 sm:max-w-xs">
            <Label htmlFor="set-limit">{t("agents.setUsageLimit")}</Label>
            <Input
              id="set-limit"
              type="number"
              min={100}
              max={100000}
              step={1}
              inputMode="numeric"
              dir="ltr"
              value={limitRaw}
              onChange={(e) => {
                setLimitRaw(e.target.value);
                setLimitError(false);
              }}
              placeholder={t("agents.setUsageLimitPh")}
              aria-invalid={limitError}
            />
            {limitError ? (
              <p className="text-xs text-destructive" role="alert">{t("agents.usageLimitInvalid")}</p>
            ) : (
              <p className="text-xs text-muted-foreground">{t("agents.setUsageLimitHint")}</p>
            )}
          </div>
          <Button onClick={save} disabled={!canManage || saveMut.isPending || !name.trim()}>
            {saveMut.isPending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </fieldset>
      </SectionCard>

      {/* ADMIN-only: the server rejects DELETE for AGENT_MANAGER, so the zone
          is hidden entirely below ADMIN rather than rendered disabled. */}
      {canDelete ? (
      <section className="rounded-xl border border-destructive/30 bg-destructive/10 p-4" aria-label={t("agents.dangerTitle")}>
        <h2 className="text-sm font-bold text-destructive">{t("agents.dangerTitle")}</h2>
        <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">{t("agents.dangerDesc")}</p>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" size="sm" className="mt-3" disabled={!canManage || removeMut.isPending}>
              {removeMut.isPending ? <Spinner /> : <Trash2 className="size-4" aria-hidden />}
              {t("agents.dangerDelete")}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("agents.deleteTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{t("agents.deleteDesc", { name: agent.name })}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                className={destructiveDialogAction}
                disabled={removeMut.isPending}
                onClick={(e) => {
                  e.preventDefault();
                  removeMut.mutate();
                }}
              >
                {removeMut.isPending ? <Spinner /> : null}
                {t("agents.dangerDelete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </section>
      ) : null}
    </div>
  );
}
