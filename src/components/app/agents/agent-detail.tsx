"use client";
// AgentDetail — full agent workspace: overview, playground, knowledge, instructions, actions, channels, settings.
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useApp, can } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StatusBadge, LoadingBlock, ErrRetry, PURPOSE_ICON, Spinner, IconChip, destructiveDialogAction } from "@/components/shared/ui-bits";
import { OverviewTab } from "@/components/app/agents/agent-overview-tab";
import { InstructionsTab } from "@/components/app/agents/agent-instructions-tab";
import { ActionsTab } from "@/components/app/agents/agent-actions-tab";
import { ChannelsTab } from "@/components/app/agents/agent-channels-tab";
import { SettingsTab } from "@/components/app/agents/agent-settings-tab";
import { SourceManager } from "@/components/app/agents/source-manager";
import { VersionHistory } from "@/components/app/agents/version-history";
import { Playground } from "@/components/app/agents/playground";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  Archive, ArrowLeft, Check, Copy, Ellipsis, ExternalLink, Pause, Play, Rocket, Sparkles, Trash2,
} from "lucide-react";

type StatusAction = "publish" | "pause" | "resume" | "archive" | "duplicate";

// ISSUE-101 B6 — playground split ratio persists for the browser session.
const PG_SPLIT_KEY = "wasil.pgSplit";
const PG_SPLIT_DEFAULT: [number, number] = [65, 35];

// Tab ids (single source for the deep-link whitelist — ISSUE-110 phase 5).
const AGENT_DETAIL_TABS: readonly string[] = ["overview", "playground", "knowledge", "instructions", "actions", "channels", "settings"];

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
  const [activeTab, setActiveTab] = React.useState(() => {
    // Onboarding deep-link (ISSUE-110 phase 5): the store's agentTab names the
    // target tab. Read ONCE at mount — applyNavigation clears it on the next
    // navigation, so it never sticks. Whitelisted: a stray value would leave
    // the controlled Tabs with NO active tab (all panels hidden).
    const deep = useApp.getState().agentTab;
    return deep && AGENT_DETAIL_TABS.includes(deep) ? deep : "overview";
  });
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

  // ── Playground split (ISSUE-101 B6) ───────────────────────────────
  // Testing an agent benefits from seeing its instructions/greeting beside
  // the chat, so the playground tab becomes a resizable chat ↔ test-brief
  // split (batch plan B6). The ratio persists in sessionStorage for the
  // session: lazy-initialized once (length/NaN validated, guarded for SSR
  // prerender and privacy mode), 65/35 fallback; onLayout writes it back.
  const isMobile = useIsMobile();
  const [pgSplit] = React.useState<[number, number]>(() => {
    try {
      const raw = sessionStorage.getItem(PG_SPLIT_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length >= 2) {
          const chat = Number(parsed[0]);
          const brief = Number(parsed[1]);
          if (Number.isFinite(chat) && Number.isFinite(brief)) return [chat, brief];
        }
      }
    } catch {
      // SSR prerender or privacy mode — fall through to the default split.
    }
    return PG_SPLIT_DEFAULT;
  });
  const onPgLayout = React.useCallback((sizes: number[]) => {
    try {
      sessionStorage.setItem(PG_SPLIT_KEY, JSON.stringify(sizes));
    } catch {
      // Privacy mode — the ratio just won't persist this session.
    }
  }, []);

  if (!agentId) return <LoadingBlock />;

  if (agentQ.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        {/* Shaped header skeleton — icon chip + two text bars + button row. */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 sm:p-6" role="status" aria-busy="true" aria-label={t("agents.title")}>
          <Skeleton className="size-10 rounded-xl" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-3.5 w-1/3" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-20 rounded-lg" />
            <Skeleton className="size-9 rounded-lg" />
            <Skeleton className="size-9 rounded-lg" />
          </div>
        </div>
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

  // ISSUE-101 B6 — a single Playground element shared by the desktop split and
  // the mobile stack: whichever layout useIsMobile picks, only ONE chat
  // instance is ever mounted (never two with different state).
  const playgroundEl = <Playground agentId={agent.id} agentName={agent.name} greeting={agent.greeting} />;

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
        {/* Breadcrumb — Agents / {name} (ISSUE-092). The parent link calls the
            store navigate("agents") — the same call as the back arrow below —
            so the unsaved-changes guard and URL sync behave identically. The
            kit separator chevron already mirrors for RTL (rtl:-scale-x-100). */}
        <Breadcrumb aria-label={t("agents.breadcrumbLabel")} className="mb-1">
          <BreadcrumbList className="text-xs sm:text-sm">
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                {/* Touch target: min-h-11 (44px) on mobile; compact on desktop
                    with a small negative-y so the header stays tight. */}
                <button
                  type="button"
                  onClick={() => navigate("agents")}
                  className="inline-flex min-h-11 items-center rounded-xs px-1 -ms-1 -my-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-8 sm:-my-1"
                >
                  {t("nav.agents")}
                </button>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage dir="auto" className="max-w-40 truncate sm:max-w-72">
                {agent.name}
              </BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div className="flex flex-wrap items-start gap-3">
          <Button variant="ghost" size="icon" className="-ms-2 shrink-0" onClick={() => navigate("agents")} aria-label={t("common.back")}>
            <ArrowLeft className="flip-rtl size-4" aria-hidden />
          </Button>
          <IconChip icon={Icon} size="lg" className="rounded-xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="line-clamp-2 text-xl font-bold tracking-tight rtl:tracking-normal sm:text-2xl" dir="auto">{agent.name}</h1>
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
            {/* QA S2: one filled primary action per screen — Publish update is
                the ONLY default-variant button in the header; pause/resume
                stay outline and the overflow menu is ghost. */}
            {agent.status === "ACTIVE" ? (
              <GatedButton allowed={canManage} busy={statusMut.isPending} label={t("agents.noPermission")} onClick={() => statusMut.mutate("publish")}>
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

            {/* Version history (ISSUE-124) — snapshots exist only after the
                first publish, so the button is most useful on ACTIVE agents,
                but stays available on every status (a rolled-back-then-paused
                agent still has history worth inspecting). */}
            <VersionHistory agent={agent} canManage={canManage} invalidate={invalidateAgent} />

            {canManage ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  {/* QA S2: ghost (not outline) — the overflow menu must not
                      compete with the filled Publish action for attention. */}
                  <Button variant="ghost" size="icon" className="size-11 text-muted-foreground hover:text-foreground sm:size-9" aria-label={t("common.actions")}>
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
                  <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground" disabled aria-label={t("common.actions")}>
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
        {/* Horizontally scrollable on mobile — flex-nowrap + overflow-x-auto
            instead of wrapping (triggers keep their kit whitespace-nowrap). */}
        <TabsList className="scroll-slim h-auto w-full flex-nowrap justify-start overflow-x-auto gap-0.5">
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

        {/* ISSUE-101 B6 — playground tab: resizable chat ↔ test-brief split.
            Why: testing an agent benefits from seeing its instructions and
            greeting beside the chat; resizable per the batch plan, with the
            ratio persisted in sessionStorage. Mobile (<768px) stacks both
            cards. Both layouts render the SAME playgroundEl so the chat mounts
            EXACTLY ONCE, and forceMount + CSS hiding still keep it mounted
            across tab switches. */}
        <TabsContent value="playground" forceMount className="outline-none data-[state=inactive]:hidden">
          {isMobile ? (
            <div className="flex flex-col gap-3">
              {playgroundEl}
              <TestBriefCard instructions={agent.instructions} greeting={agent.greeting} />
            </div>
          ) : (
            <ResizablePanelGroup direction="horizontal" onLayout={onPgLayout}>
              <ResizablePanel defaultSize={pgSplit[0]} minSize={40}>
                {playgroundEl}
              </ResizablePanel>
              <ResizableHandle withHandle />
              <ResizablePanel defaultSize={pgSplit[1]} minSize={22} maxSize={45}>
                <TestBriefCard instructions={agent.instructions} greeting={agent.greeting} />
              </ResizablePanel>
            </ResizablePanelGroup>
          )}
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

/**
 * Test-brief card (ISSUE-101 B6) — the agent's instructions/greeting shown
 * beside the playground chat so testers can see what they are testing against.
 * Plain `rounded-xl border bg-card` section matching the file's card style;
 * the header row mirrors the Playground header (Sparkles + text-sm semibold).
 */
function TestBriefCard({ instructions, greeting }: { instructions?: string | null; greeting?: string | null }) {
  const { t } = useI18n();
  return (
    <section aria-label={t("uifix.pg.briefTitle")} className="flex flex-col overflow-hidden rounded-xl border bg-card md:h-full">
      {/* Header row — mirrors the Playground header. */}
      <div className="flex min-w-0 items-center gap-2 border-b px-4 py-2.5">
        <Sparkles className="size-4 shrink-0 text-primary" aria-hidden />
        <span className="truncate text-sm font-semibold">{t("uifix.pg.briefTitle")}</span>
      </div>
      {/* Body scrolls independently: capped on mobile, fills the panel on desktop. */}
      <div className="scroll-slim flex max-h-64 flex-col gap-3 overflow-y-auto p-4 md:min-h-0 md:max-h-none md:flex-1">
        <div className="flex flex-col gap-1">
          <span className="text-2xs font-medium uppercase tracking-wide text-muted-foreground rtl:tracking-normal">{t("agents.tabInstructions")}</span>
          {instructions && instructions.trim() ? (
            <p dir="auto" className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{instructions}</p>
          ) : (
            <p className="text-xs text-muted-foreground">{t("uifix.pg.briefEmpty")}</p>
          )}
        </div>
        {greeting && greeting.trim() ? (
          <div className="flex flex-col gap-1">
            <span className="text-2xs font-medium uppercase tracking-wide text-muted-foreground rtl:tracking-normal">{t("agents.insGreeting")}</span>
            <p dir="auto" className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{greeting}</p>
          </div>
        ) : null}
      </div>
    </section>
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
