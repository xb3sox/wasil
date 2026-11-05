"use client";
// AgentsView — list of AI agents with status filters and quick actions.
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useApp, can } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtRelative } from "@/lib/format";
import type { AgentDTO, AgentStatus } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PageHeader, StatusBadge, EmptyState, PURPOSE_ICON, destructiveDialogAction, Spinner } from "@/components/shared/ui-bits";
import { AgentWizard } from "@/components/app/agents/agent-wizard";
import {
  Archive, Bot, Copy, Ellipsis, Pause,
  Pencil, Play, Plus, Rocket, SearchX, Sparkles, Trash2,
} from "lucide-react";

type StatusFilter = "ALL" | AgentStatus;
type ToggleAction = "pause" | "resume" | "archive" | "duplicate";

const FILTERS: StatusFilter[] = ["ALL", "DRAFT", "ACTIVE", "PAUSED", "ARCHIVED"];

export function AgentsView() {
  const { t, lang } = useI18n();
  const { navigate, activeRole } = useApp();
  const { toast } = useToast();
  const qc = useQueryClient();
  const canManage = can(activeRole, "AGENT_MANAGER");
  // DELETE /api/agents/[id] is ADMIN-gated server-side — the menu item is
  // hidden for AGENT_MANAGER (archive stays available).
  const canDelete = can(activeRole, "ADMIN");

  const [filter, setFilter] = React.useState<StatusFilter>("ALL");
  const [wizardOpen, setWizardOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<AgentDTO | null>(null);
  const [togglingId, setTogglingId] = React.useState<string | null>(null);

  const agentsQ = useQuery({ queryKey: ["agents"], queryFn: () => api.agents.list() });
  const agents = agentsQ.data ?? [];
  const filtered = filter === "ALL" ? agents : agents.filter((a) => a.status === filter);

  const toggleMut = useMutation({
    mutationFn: (v: { id: string; action: ToggleAction }) => {
      if (v.action === "pause") return api.agents.pause(v.id);
      if (v.action === "resume") return api.agents.resume(v.id);
      if (v.action === "archive") return api.agents.archive(v.id);
      return api.agents.duplicate(v.id);
    },
    onSuccess: (_data, v) => {
      qc.invalidateQueries({ queryKey: ["agents"] });
      const title =
        v.action === "pause"
          ? t("agents.pausedToast")
          : v.action === "resume"
            ? t("agents.resumedToast")
            : v.action === "archive"
              ? t("agents.archivedToast")
              : t("agents.duplicatedToast");
      toast({ title });
    },
    onError: (err) => toast({ title: t("common.error"), description: errorMessage(err), variant: "destructive" }),
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => api.agents.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agents"] });
      toast({ title: t("agents.deletedToast") });
      setDeleteTarget(null);
    },
    onError: (err) => toast({ title: t("common.error"), description: errorMessage(err), variant: "destructive" }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("agents.title")}
        subtitle={t("agents.subtitle")}
        actions={
          canManage ? (
            <Button className="min-h-11 sm:min-h-9" onClick={() => setWizardOpen(true)}>
              <Plus className="size-4" aria-hidden />
              {t("agents.newAgent")}
            </Button>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={0} className="inline-block rounded-md">
                  <Button disabled className="min-h-11 sm:min-h-9">
                    <Plus className="size-4" aria-hidden />
                    {t("agents.newAgent")}
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>{t("agents.noPermission")}</TooltipContent>
            </Tooltip>
          )
        }
      />

      {/* Status filter chips */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("common.status")}>
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            aria-pressed={filter === f}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              filter === f ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {t(f === "ALL" ? "agents.filterAll" : `agents.filter${f}`)}
          </button>
        ))}
      </div>

      {/* Content */}
      {agentsQ.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-44 rounded-xl" />
          ))}
        </div>
      ) : agentsQ.isError ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive" role="alert">
          <span className="flex-1">{errorMessage(agentsQ.error)}</span>
          <Button variant="outline" size="sm" onClick={() => void agentsQ.refetch()}>
            {t("common.retry")}
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        agents.length === 0 ? (
          // Truly empty — nothing exists yet.
          <EmptyState
            icon={Bot}
            title={t("agents.emptyTitle")}
            description={t("agents.emptyDesc")}
            action={
              canManage ? (
                <Button onClick={() => setWizardOpen(true)}>
                  <Plus className="size-4" aria-hidden />
                  {t("agents.newAgent")}
                </Button>
              ) : undefined
            }
          />
        ) : (
          // Exists but the active status filter excluded everything — offer a
          // way back instead of showing the misleading "no agents yet" copy.
          <EmptyState
            icon={SearchX}
            title={t("agents.filterEmpty")}
            action={
              <Button variant="outline" size="sm" onClick={() => setFilter("ALL")}>
                {t("agents.clearFilters")}
              </Button>
            }
          />
        )
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((a) => (
            <AgentCard
              key={a.id}
              agent={a}
              canManage={canManage}
              canDelete={canDelete}
              onOpen={() => navigate("agent-detail", { agentId: a.id })}
              onToggle={(action) => {
                // Track the in-flight agent so only ITS actions disable — a
                // global isPending froze every other card mid-toggle.
                setTogglingId(a.id);
                toggleMut.mutate({ id: a.id, action }, { onSettled: () => setTogglingId(null) });
              }}
              toggling={togglingId === a.id}
              onDelete={() => setDeleteTarget(a)}
            />
          ))}
        </div>
      )}

      <AgentWizard open={wizardOpen} onClose={() => setWizardOpen(false)} />

      {/* Delete confirm */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("agents.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("agents.deleteDesc", { name: deleteTarget?.name ?? "" })}</AlertDialogDescription>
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

function AgentCard({
  agent,
  canManage,
  canDelete,
  onOpen,
  onToggle,
  toggling,
  onDelete,
}: {
  agent: AgentDTO;
  canManage: boolean;
  canDelete: boolean;
  onOpen: () => void;
  onToggle: (action: ToggleAction) => void;
  toggling: boolean;
  onDelete: () => void;
}) {
  const { t, lang } = useI18n();
  const Icon = PURPOSE_ICON[agent.purpose] ?? Sparkles;
  const desc = agent.description?.trim() || t(`agents.purpose${agent.purpose}Desc`);

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className="card-hover group relative flex cursor-pointer flex-col gap-3 rounded-xl border bg-card p-4 outline-none transition focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={agent.name}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary" aria-hidden>
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold" dir="auto">{agent.name}</h3>
          <div className="mt-1.5">
            <StatusBadge status={agent.status} />
          </div>
        </div>
        <div onClick={stop} onKeyDown={stop}>
          {canManage ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-9"
                  aria-label={t("common.actions")}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Ellipsis className="size-4" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onClick={onOpen}>
                  <Pencil className="size-4" aria-hidden />
                  {t("agents.menuOpen")}
                </DropdownMenuItem>
                {agent.status === "ACTIVE" ? (
                  <DropdownMenuItem disabled={toggling} onClick={() => onToggle("pause")}>
                    <Pause className="size-4" aria-hidden />
                    {t("agents.menuPause")}
                  </DropdownMenuItem>
                ) : null}
                {agent.status === "PAUSED" ? (
                  <DropdownMenuItem disabled={toggling} onClick={() => onToggle("resume")}>
                    <Play className="size-4" aria-hidden />
                    {t("agents.menuResume")}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem disabled={toggling} onClick={() => onToggle("duplicate")}>
                  <Copy className="size-4" aria-hidden />
                  {t("agents.menuDuplicate")}
                </DropdownMenuItem>
                {agent.status !== "ARCHIVED" ? (
                  <DropdownMenuItem disabled={toggling} onClick={() => onToggle("archive")}>
                    <Archive className="size-4" aria-hidden />
                    {t("agents.menuArchive")}
                  </DropdownMenuItem>
                ) : null}
                {canDelete ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={onDelete}>
                      <Trash2 className="size-4" aria-hidden />
                      {t("agents.menuDelete")}
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={0} className="inline-block rounded-md">
                  <Button variant="ghost" size="icon" className="size-9" disabled aria-label={t("common.actions")}>
                    <Ellipsis className="size-4" aria-hidden />
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>{t("agents.noPermission")}</TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>

      <p className="line-clamp-2 min-h-10 text-sm text-muted-foreground">{desc}</p>

      <div className="mt-auto flex items-center justify-between text-xs text-muted-foreground">
        <span>{t("agents.created", { time: fmtRelative(agent.createdAt, lang) })}</span>
        {agent.status === "DRAFT" ? (
          // Passive hint, NOT a CTA — the Rocket + "publish" label read as a
          // button but only opened the card; publishing lives in agent-detail.
          <span className="inline-flex items-center gap-1">
            <Rocket className="size-3" aria-hidden />
            {t("agents.draftHint")}
          </span>
        ) : null}
      </div>
    </div>
  );
}
