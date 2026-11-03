"use client";
// AgentDetail — full agent workspace: overview, playground, knowledge, instructions, actions, channels, settings.
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useApp, can } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtNumber, percent } from "@/lib/format";
import type { AgentDTO, AgentPurpose, ResponseLength, Tone, WidgetConfig } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StatCard, StatusBadge, EmptyState, SectionCard, LoadingBlock } from "@/components/shared/ui-bits";
import { SourceManager } from "@/components/app/agents/source-manager";
import { Playground } from "@/components/app/agents/playground";
import {
  Archive, ArrowLeft, Bot, CalendarDays, Check, Copy, Ellipsis, Headphones, MessageCircle,
  MessagesSquare, Pause, Play, Plus, Rocket, Sparkles, Trash2, TrendingUp, X,
  UserPlus, UserRoundCog,
} from "lucide-react";

const PURPOSE_ICON: Record<AgentPurpose, React.ComponentType<{ className?: string }>> = {
  SUPPORT: Headphones,
  SALES: TrendingUp,
  APPOINTMENTS: CalendarDays,
  GENERAL: Sparkles,
};

const WIDGET_COLORS = ["#0f766e", "#059669", "#d97706", "#e11d48", "#475569", "#7c3aed"];
// Prompt starters (Chatbase-style chips) — hard cap shown in the UI and enforced on save.
const MAX_PROMPTS = 4;
type StatusAction = "publish" | "pause" | "resume" | "archive" | "duplicate";

export function AgentDetail() {
  const { t } = useI18n();
  const { toast } = useToast();
  const qc = useQueryClient();
  const agentId = useApp((s) => s.agentId);
  const navigate = useApp((s) => s.navigate);
  const activeRole = useApp((s) => s.activeRole);
  const canManage = can(activeRole, "AGENT_MANAGER");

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
      if (action === "publish") toast({ title: t("agents.published"), description: t("agents.publishedDesc") });
      else if (action === "pause") toast({ title: t("agents.pausedToast") });
      else if (action === "resume") toast({ title: t("agents.resumedToast") });
      else if (action === "archive") toast({ title: t("agents.archivedToast") });
      else toast({ title: t("agents.duplicatedToast") });
    },
    onError: (err) => toast({ title: t("common.error"), description: errorMessage(err) }),
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => api.agents.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agents"] });
      toast({ title: t("agents.deletedToast") });
      navigate("agents");
    },
    onError: (err) => toast({ title: t("common.error"), description: errorMessage(err) }),
  });

  // Header ⋯ menu delete must confirm first — same irreversible action as the
  // settings-tab danger zone, so it gets the same guard dialog.
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  if (!agentId) return <LoadingBlock />;

  if (agentQ.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-9 w-full max-w-xl rounded-lg" />
        <LoadingBlock />
      </div>
    );
  }

  if (agentQ.isError || !agentQ.data) {
    return (
      <EmptyState
        icon={Bot}
        title={t("common.error")}
        description={errorMessage(agentQ.error)}
        action={
          <Button variant="outline" onClick={() => void agentQ.refetch()}>
            {t("common.retry")}
          </Button>
        }
      />
    );
  }

  const agent = agentQ.data;
  const Icon = PURPOSE_ICON[agent.purpose] ?? Sparkles;

  return (
    <div className="space-y-4">
      {/* Header card */}
      <section className="rounded-xl border bg-card p-4 sm:p-6" aria-label={agent.name}>
        <div className="flex flex-wrap items-start gap-3">
          <Button variant="ghost" size="icon" className="-ms-2 shrink-0" onClick={() => navigate("agents")} aria-label={t("common.back")}>
            <ArrowLeft className="flip-rtl size-4" aria-hidden />
          </Button>
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary" aria-hidden>
            <Icon className="size-5.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-bold sm:text-2xl">{agent.name}</h1>
              <StatusBadge status={agent.status} />
              <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                {agent.publicId}
              </code>
            </div>
            {agent.description ? <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{agent.description}</p> : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {agent.status === "DRAFT" ? (
              <GatedButton allowed={canManage} busy={statusMut.isPending} label={t("agents.noPermission")} onClick={() => statusMut.mutate("publish")}>
                {statusMut.isPending ? <span className="block size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden /> : <Rocket className="size-4" aria-hidden />}
                {t("agents.publish")}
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
                  <Button variant="outline" size="icon" aria-label={t("common.actions")}>
                    <Ellipsis className="size-4" aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem disabled={statusMut.isPending} onClick={() => statusMut.mutate("duplicate")}>
                    <Copy className="size-4" aria-hidden />
                    {t("agents.menuDuplicate")}
                  </DropdownMenuItem>
                  {agent.status !== "ARCHIVED" ? (
                    <DropdownMenuItem disabled={statusMut.isPending} onClick={() => statusMut.mutate("archive")}>
                      <Archive className="size-4" aria-hidden />
                      {t("agents.menuArchive")}
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => setConfirmDelete(true)}>
                    <Trash2 className="size-4" aria-hidden />
                    {t("agents.menuDelete")}
                  </DropdownMenuItem>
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
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 dark:bg-destructive/60"
              disabled={removeMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                removeMut.mutate(agent.id);
              }}
            >
              {removeMut.isPending ? <span className="block size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden /> : null}
              {t("agents.menuDelete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Tabs */}
      <Tabs defaultValue="overview" className="gap-4">
        <TabsList className="h-auto w-full flex-wrap justify-start gap-0.5">
          <TabsTrigger value="overview">{t("agents.tabOverview")}</TabsTrigger>
          <TabsTrigger value="playground">{t("agents.tabPlayground")}</TabsTrigger>
          <TabsTrigger value="knowledge">{t("agents.tabKnowledge")}</TabsTrigger>
          <TabsTrigger value="instructions">{t("agents.tabInstructions")}</TabsTrigger>
          <TabsTrigger value="actions">{t("agents.tabActions")}</TabsTrigger>
          <TabsTrigger value="channels">{t("agents.tabChannels")}</TabsTrigger>
          <TabsTrigger value="settings">{t("agents.tabSettings")}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-3 outline-none">
          <OverviewTab agent={agent} stats={statsQ.data} loading={statsQ.isLoading} />
        </TabsContent>

        <TabsContent value="playground" className="outline-none">
          <Playground agentId={agent.id} agentName={agent.name} greeting={agent.greeting} />
        </TabsContent>

        <TabsContent value="knowledge" className="outline-none">
          <SourceManager agentId={agent.id} />
        </TabsContent>

        <TabsContent value="instructions" className="outline-none">
          <InstructionsTab agent={agent} canManage={canManage} invalidate={invalidateAgent} />
        </TabsContent>

        <TabsContent value="actions" className="outline-none">
          <ActionsTab agent={agent} canManage={canManage} invalidate={invalidateAgent} />
        </TabsContent>

        <TabsContent value="channels" className="outline-none">
          <ChannelsTab agent={agent} canManage={canManage} invalidate={invalidateAgent} />
        </TabsContent>

        <TabsContent value="settings" className="outline-none">
          <SettingsTab agent={agent} canManage={canManage} invalidate={invalidateAgent} />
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
        <span tabIndex={0} className="inline-block rounded-md">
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
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label={t("agents.statConversations")} value={fmtNumber(stats?.conversations30d ?? 0, lang)} icon={MessagesSquare} loading={loading} />
        <StatCard label={t("agents.statMessages")} value={fmtNumber(stats?.messages30d ?? 0, lang)} icon={MessageCircle} loading={loading} tone="primary" />
        <StatCard label={t("agents.statEscalations")} value={fmtNumber(stats?.escalations30d ?? 0, lang)} icon={UserRoundCog} loading={loading} tone="warning" />
        <StatCard label={t("agents.statLeads")} value={fmtNumber(stats?.leads30d ?? 0, lang)} icon={UserPlus} loading={loading} tone="success" />
      </div>

      <div className="rounded-xl border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-medium text-muted-foreground">{t("agents.coverage")}</span>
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

function InstructionsTab({ agent, canManage, invalidate }: { agent: AgentDTO; canManage: boolean; invalidate: () => void }) {
  const { t } = useI18n();
  const { toast } = useToast();

  const [instructions, setInstructions] = React.useState(agent.instructions ?? "");
  const [escalationRules, setEscalationRules] = React.useState(agent.escalationRules ?? "");
  const [tone, setTone] = React.useState<Tone>(agent.tone);
  const [responseLength, setResponseLength] = React.useState<ResponseLength>(agent.responseLength);
  const [greeting, setGreeting] = React.useState(agent.greeting ?? "");
  const [language, setLanguage] = React.useState(agent.defaultLanguage === "en" ? "en" : "ar");

  // Reseed ONLY when the agent id changes. Re-seeding on agent.updatedAt
  // (previously) wiped unsaved edits whenever any header action (publish/
  // pause/duplicate) refetched the agent mid-edit.
  const seededIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededIdRef.current === agent.id) return;
    seededIdRef.current = agent.id;
    setInstructions(agent.instructions ?? "");
    setEscalationRules(agent.escalationRules ?? "");
    setTone(agent.tone);
    setResponseLength(agent.responseLength);
    setGreeting(agent.greeting ?? "");
    setLanguage(agent.defaultLanguage === "en" ? "en" : "ar");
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
      toast({ title: t("agents.savedToast") });
      invalidate();
    },
    onError: (err) => toast({ title: t("common.error"), description: errorMessage(err) }),
  });

  return (
    <SectionCard title={t("agents.insTitle")} subtitle={t("agents.insSub")}>
      <fieldset disabled={!canManage} className="space-y-4 disabled:opacity-70">
        <div className="space-y-1.5">
          <Label htmlFor="ag-instructions">{t("agents.insInstructions")}</Label>
          <Textarea id="ag-instructions" rows={6} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder={t("agents.insInstructionsHint")} className="scroll-slim" />
          <p className="text-xs text-muted-foreground">{t("agents.insInstructionsHint")}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ag-escalation">{t("agents.insEscalation")}</Label>
          <Textarea id="ag-escalation" rows={3} value={escalationRules} onChange={(e) => setEscalationRules(e.target.value)} placeholder={t("agents.insEscalationHint")} className="scroll-slim" />
          <p className="text-xs text-muted-foreground">{t("agents.insEscalationHint")}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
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
          <div className="space-y-1.5">
            <Label>{t("agents.insLength")}</Label>
            <RadioGroup value={responseLength} onValueChange={(v) => setResponseLength(v as ResponseLength)} className="flex flex-wrap gap-2">
              {(["CONCISE", "BALANCED", "DETAILED"] as ResponseLength[]).map((rl) => (
                <Label
                  key={rl}
                  htmlFor={`ins-rl-${rl}`}
                  className={cn("flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition", responseLength === rl ? "border-primary bg-primary/5" : "hover:border-primary/40")}
                >
                  <RadioGroupItem id={`ins-rl-${rl}`} value={rl} />
                  {t(`agents.rl${rl}`)}
                </Label>
              ))}
            </RadioGroup>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ag-greeting">{t("agents.insGreeting")}</Label>
          <Textarea id="ag-greeting" rows={2} value={greeting} onChange={(e) => setGreeting(e.target.value)} placeholder={t("agents.perGreetingPh")} className="scroll-slim" />
        </div>
        <div className="space-y-1.5">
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
          <Button onClick={() => saveMut.mutate()} disabled={!canManage || saveMut.isPending}>
            {saveMut.isPending ? <span className="block size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden /> : null}
            {t("common.save")}
          </Button>
          {!canManage ? <span className="text-xs text-muted-foreground">{t("agents.noPermission")}</span> : null}
        </div>
      </fieldset>
    </SectionCard>
  );
}

/* ─────────────────────────── Actions tab ──────────────────────────── */

function ActionsTab({ agent, canManage, invalidate }: { agent: AgentDTO; canManage: boolean; invalidate: () => void }) {
  const { t } = useI18n();
  const { toast } = useToast();

  const [captureLead, setCaptureLead] = React.useState(Boolean(agent.actions?.captureLead));
  const [appointmentBooking, setAppointmentBooking] = React.useState(Boolean(agent.actions?.appointmentBooking));
  const [escalateOnUnknown, setEscalateOnUnknown] = React.useState(agent.actions?.escalateOnUnknown !== false);
  const [services, setServices] = React.useState<string[]>(agent.actions?.appointmentServices ?? []);
  const [serviceInput, setServiceInput] = React.useState("");

  const seededActionsRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededActionsRef.current === agent.id) return;
    seededActionsRef.current = agent.id;
    setCaptureLead(Boolean(agent.actions?.captureLead));
    setAppointmentBooking(Boolean(agent.actions?.appointmentBooking));
    setEscalateOnUnknown(agent.actions?.escalateOnUnknown !== false);
    setServices(agent.actions?.appointmentServices ?? []);
  }, [agent.id, agent.actions]);

  const saveMut = useMutation({
    mutationFn: () =>
      api.agents.update(agent.id, {
        actions: { captureLead, appointmentBooking, appointmentServices: appointmentBooking ? services : [], escalateOnUnknown },
      }),
    onSuccess: () => {
      toast({ title: t("agents.savedToast") });
      invalidate();
    },
    onError: (err) => toast({ title: t("common.error"), description: errorMessage(err) }),
  });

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
      <div className="space-y-3">
        <fieldset disabled={!canManage} className="space-y-3 disabled:opacity-70">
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
            <div className="space-y-2 rounded-xl border p-4">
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
        <div className="flex items-center gap-2">
          <Button onClick={() => saveMut.mutate()} disabled={!canManage || saveMut.isPending}>
            {saveMut.isPending ? <span className="block size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden /> : null}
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

/* ─────────────────────────── Channels tab ─────────────────────────── */

function ChannelsTab({ agent, canManage, invalidate }: { agent: AgentDTO; canManage: boolean; invalidate: () => void }) {
  const { t, lang } = useI18n();
  const { toast } = useToast();

  const [color, setColor] = React.useState(agent.widgetConfig?.color ?? WIDGET_COLORS[0]);
  const [position, setPosition] = React.useState<"start" | "end">(agent.widgetConfig?.position ?? "end");
  const [welcomeMessage, setWelcomeMessage] = React.useState(agent.widgetConfig?.welcomeMessage ?? "");
  const [displayName, setDisplayName] = React.useState(agent.widgetConfig?.displayName ?? "");
  // Prompt starters always render at least one (possibly blank) row — blank rows
  // are dropped on save. Branding is on by default when absent.
  const [prompts, setPrompts] = React.useState<string[]>(
    agent.widgetConfig?.suggestedPrompts?.length ? agent.widgetConfig.suggestedPrompts.slice(0, MAX_PROMPTS) : [""],
  );
  const [showBranding, setShowBranding] = React.useState(agent.widgetConfig?.showBranding ?? true);
  const [origin, setOrigin] = React.useState("");
  const [copied, setCopied] = React.useState(false);
  const copyTimerRef = React.useRef<number | null>(null);

  const seededWidgetRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededWidgetRef.current === agent.id) return;
    seededWidgetRef.current = agent.id;
    setColor(agent.widgetConfig?.color ?? WIDGET_COLORS[0]);
    setPosition(agent.widgetConfig?.position ?? "end");
    setWelcomeMessage(agent.widgetConfig?.welcomeMessage ?? "");
    setDisplayName(agent.widgetConfig?.displayName ?? "");
    setPrompts(agent.widgetConfig?.suggestedPrompts?.length ? agent.widgetConfig.suggestedPrompts.slice(0, MAX_PROMPTS) : [""]);
    setShowBranding(agent.widgetConfig?.showBranding ?? true);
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
    mutationFn: (cfg: WidgetConfig) => api.agents.update(agent.id, { widgetConfig: cfg }),
    onSuccess: () => {
      toast({ title: t("agents.savedToast") });
      invalidate();
    },
    onError: (err) => toast({ title: t("common.error"), description: errorMessage(err) }),
  });

  const updatePrompt = (i: number, v: string) => setPrompts((prev) => prev.map((p, j) => (j === i ? v : p)));
  const removePrompt = (i: number) => setPrompts((prev) => (prev.length <= 1 ? [""] : prev.filter((_, j) => j !== i)));
  const addPrompt = () => setPrompts((prev) => (prev.length >= MAX_PROMPTS ? prev : [...prev, ""]));

  const snippet = `<script src="${origin}/widget.js" data-agent="${agent.publicId}" defer></script>`;

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      toast({ title: t("common.copied") });
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Real failure copy — "نسخ الكود" was a label, not a message.
      toast({
        title: t("common.error"),
        description: lang === "en" ? "Couldn't access the clipboard — copy the snippet manually" : "تعذر الوصول للحافظة — انسخ الكود يدويًا",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard title={t("agents.chTitle")} subtitle={t("agents.chSub")}>
        <fieldset disabled={!canManage} className="space-y-4 disabled:opacity-70">
          <div className="space-y-1.5">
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
                  className={cn("size-8 rounded-full border border-black/10 transition", color === c ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : "hover:scale-105")}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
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
          <div className="space-y-1.5">
            <Label htmlFor="ch-welcome">{t("agents.chWelcome")}</Label>
            <Input id="ch-welcome" value={welcomeMessage} onChange={(e) => setWelcomeMessage(e.target.value)} placeholder={t("agents.chWelcomePh")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ch-display">{t("agents.chDisplayName")}</Label>
            <Input id="ch-display" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t("agents.chDisplayNamePh")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ch-prompt-0">{t("widgetCfg.promptsTitle")}</Label>
            <p className="text-xs text-muted-foreground">{t("widgetCfg.promptsSub")}</p>
            <div className="space-y-2" role="list" aria-label={t("widgetCfg.promptsTitle")}>
              {prompts.map((p, i) => (
                <div key={i} role="listitem" className="flex items-center gap-2">
                  <Input
                    id={`ch-prompt-${i}`}
                    value={p}
                    onChange={(e) => updatePrompt(i, e.target.value)}
                    placeholder={t("widgetCfg.promptsPh")}
                    maxLength={120}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="shrink-0 text-muted-foreground hover:text-destructive"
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
          <div className="flex items-center justify-between gap-3 rounded-xl border p-4">
            <Label htmlFor="ch-branding" className="text-sm font-semibold">{t("widgetCfg.branding")}</Label>
            <Switch id="ch-branding" checked={showBranding} onCheckedChange={setShowBranding} className="shrink-0" />
          </div>
          <Button
            onClick={() => {
              // Blank/whitespace rows are dropped, trimmed and capped at 4; the
              // rest of widgetConfig (color/position/welcome/displayName) is
              // merged as before so nothing previously saved is lost.
              const suggestedPrompts = prompts.map((p) => p.trim()).filter(Boolean).slice(0, MAX_PROMPTS);
              saveMut.mutate({ ...agent.widgetConfig, color, position, welcomeMessage, displayName, suggestedPrompts, showBranding });
            }}
            disabled={!canManage || saveMut.isPending}
          >
            {saveMut.isPending ? <span className="block size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden /> : null}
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
    </div>
  );
}

/* ─────────────────────────── Settings tab ─────────────────────────── */

function SettingsTab({ agent, canManage, invalidate }: { agent: AgentDTO; canManage: boolean; invalidate: () => void }) {
  const { t } = useI18n();
  const { toast } = useToast();
  const qc = useQueryClient();
  const navigate = useApp((s) => s.navigate);

  const [name, setName] = React.useState(agent.name);
  const [description, setDescription] = React.useState(agent.description ?? "");
  const [purpose, setPurpose] = React.useState<AgentPurpose>(agent.purpose);
  const [limitRaw, setLimitRaw] = React.useState(agent.usageLimitMessages != null ? String(agent.usageLimitMessages) : "");

  const seededMetaRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (seededMetaRef.current === agent.id) return;
    seededMetaRef.current = agent.id;
    setName(agent.name);
    setDescription(agent.description ?? "");
    setPurpose(agent.purpose);
    setLimitRaw(agent.usageLimitMessages != null ? String(agent.usageLimitMessages) : "");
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
      toast({ title: t("agents.savedToast") });
      invalidate();
      qc.invalidateQueries({ queryKey: ["agents"] });
    },
    onError: (err) => toast({ title: t("common.error"), description: errorMessage(err) }),
  });

  const save = () => {
    const trimmed = limitRaw.trim();
    if (trimmed !== "") {
      const n = Number(trimmed);
      // NaN/0/negatives previously slipped through as null (unlimited) — reject them.
      if (!Number.isFinite(n) || n < 1) {
        toast({ title: t("common.error"), description: t("agents.setUsageLimitInvalid"), variant: "destructive" });
        return;
      }
    }
    saveMut.mutate();
  };

  const removeMut = useMutation({
    mutationFn: () => api.agents.remove(agent.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agents"] });
      toast({ title: t("agents.deletedToast") });
      navigate("agents");
    },
    onError: (err) => toast({ title: t("common.error"), description: errorMessage(err) }),
  });

  return (
    <div className="space-y-4">
      <SectionCard title={t("agents.setTitle")} subtitle={t("agents.setSub")}>
        <fieldset disabled={!canManage} className="space-y-4 disabled:opacity-70">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="set-name">{t("agents.setName")}</Label>
              <Input id="set-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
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
          <div className="space-y-1.5">
            <Label htmlFor="set-desc">{t("agents.setDesc")}</Label>
            <Textarea id="set-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("agents.bizDescPh")} className="scroll-slim" />
          </div>
          <div className="space-y-1.5 sm:max-w-xs">
            <Label htmlFor="set-limit">{t("agents.setUsageLimit")}</Label>
            <Input
              id="set-limit"
              type="number"
              min={1}
              inputMode="numeric"
              dir="ltr"
              value={limitRaw}
              onChange={(e) => setLimitRaw(e.target.value)}
              placeholder={t("agents.setUsageLimitPh")}
            />
            <p className="text-xs text-muted-foreground">{t("agents.setUsageLimitHint")}</p>
          </div>
          <Button onClick={save} disabled={!canManage || saveMut.isPending || !name.trim()}>
            {saveMut.isPending ? <span className="block size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden /> : null}
            {t("common.save")}
          </Button>
        </fieldset>
      </SectionCard>

      <section className="rounded-xl border border-destructive/50 bg-destructive/5 p-4" aria-label={t("agents.dangerTitle")}>
        <h2 className="text-sm font-bold text-destructive">{t("agents.dangerTitle")}</h2>
        <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">{t("agents.dangerDesc")}</p>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" size="sm" className="mt-3" disabled={!canManage || removeMut.isPending}>
              {removeMut.isPending ? <span className="block size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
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
                className="bg-destructive text-white hover:bg-destructive/90 dark:bg-destructive/60"
                disabled={removeMut.isPending}
                onClick={(e) => {
                  e.preventDefault();
                  removeMut.mutate();
                }}
              >
                {removeMut.isPending ? <span className="block size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden /> : null}
                {t("agents.dangerDelete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </section>
    </div>
  );
}
