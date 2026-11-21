"use client";
// AgentsView — list of AI agents with status filters and quick actions.
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useApp, can } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtNumber, fmtRelative } from "@/lib/format";
import type { AgentDTO, AgentStatus } from "@/lib/types";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PageHeader, StatusBadge, EmptyState, PURPOSE_ICON, destructiveDialogAction, Spinner, ErrRetry, FilterChips, IconChip, STATUS_DOT } from "@/components/shared/ui-bits";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { AgentWizard } from "@/components/app/agents/agent-wizard";
import {
  Archive, Bot, Copy, Ellipsis, Pause,
  Pencil, Play, Plus, Rocket, Search, SearchX, Sparkles, Trash2, X,
} from "lucide-react";

type StatusFilter = "ALL" | AgentStatus;
type ToggleAction = "pause" | "resume" | "archive" | "duplicate";

const FILTERS: StatusFilter[] = ["ALL", "DRAFT", "ACTIVE", "PAUSED", "ARCHIVED"];

// STATUS_DOT (ui-bits) carries conversation statuses — agent statuses extend
// it with the same semantic token grammar (kept local, ui-bits is read-only).
const AGENT_DOT: Record<AgentStatus, string> = {
  DRAFT: "bg-muted-foreground/40",
  ACTIVE: "bg-primary",
  PAUSED: "bg-warning",
  ARCHIVED: "bg-secondary ring-1 ring-border",
};

export function AgentsView() {
  const { t, lang } = useI18n();
  const navigate = useApp((s) => s.navigate);
  const activeRole = useApp((s) => s.activeRole);
  // ⌘K palette "Create agent" action — the flag crosses the view boundary.
  // Consume-on-see: flip the local wizard open, then clear the store flag so
  // a later palette invocation re-fires even while already on this view.
  const paletteWizardOpen = useApp((s) => s.agentWizardOpen);
  const setPaletteWizardOpen = useApp((s) => s.setAgentWizardOpen);
  const qc = useQueryClient();
  const canManage = can(activeRole, "AGENT_MANAGER");
  // DELETE /api/agents/[id] is ADMIN-gated server-side — the menu item is
  // hidden for AGENT_MANAGER (archive stays available).
  const canDelete = can(activeRole, "ADMIN");

  const [filter, setFilter] = React.useState<StatusFilter>("ALL");
  const [search, setSearch] = React.useState("");
  const [wizardOpen, setWizardOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<AgentDTO | null>(null);
  const [togglingId, setTogglingId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (paletteWizardOpen) {
      setWizardOpen(true);
      setPaletteWizardOpen(false);
    }
  }, [paletteWizardOpen, setPaletteWizardOpen]);

  const agentsQ = useQuery({ queryKey: ["agents"], queryFn: () => api.agents.list() });
  const agents = agentsQ.data ?? [];
  const term = search.trim().toLowerCase();
  // Status filter + case-insensitive name search — both client-side.
  const filtered = agents.filter((a) => {
    if (filter !== "ALL" && a.status !== filter) return false;
    if (term && !a.name.toLowerCase().includes(term)) return false;
    return true;
  });
  const searching = term.length > 0 || filter !== "ALL";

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
      toast.success(title);
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => api.agents.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["agents"] });
      toast.success(t("agents.deletedToast"));
      setDeleteTarget(null);
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  return (
    <div className="flex flex-col gap-6">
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
                <span tabIndex={-1} className="inline-block rounded-md">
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

      {/* Status filter chips + name search — shared families (ISSUE-059/DS-09). */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        <FilterChips
          value={filter}
          onValueChange={setFilter}
          options={FILTERS.map((f) => ({ value: f, label: t(f === "ALL" ? "agents.filterAll" : `agents.filter${f}`) }))}
          label={t("common.status")}
        />
        {/* Search — kit InputGroup (ISSUE-101 B1): addon icon + clear chip. */}
        <InputGroup className="lg:w-72">
          <InputGroupAddon align="inline-start">
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("agents.searchPh")}
            aria-label={t("agents.searchPh")}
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
      </div>

      {/* Filtered count — live region so SR users hear the result of filtering. */}
      {agentsQ.isSuccess ? (
        <p className="text-2xs tabular-nums text-muted-foreground" role="status">
          {t("agents.countVisible", { n: fmtNumber(filtered.length, lang), total: fmtNumber(agents.length, lang) })}
        </p>
      ) : null}

      {/* Content */}
      {agentsQ.isLoading ? (
        // Shaped skeleton — mirrors the card anatomy (icon chip + title + badge,
        // two text lines) instead of three blank h-44 blocks.
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-busy="true" aria-label={t("agents.title")}>
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
              <div className="flex items-start gap-3">
                <Skeleton className="size-10 rounded-lg" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
                <Skeleton className="size-9 rounded-lg" />
              </div>
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          ))}
        </div>
      ) : agentsQ.isError ? (
        // DS-03 rule: query-level failure renders the shared ErrRetry.
        <ErrRetry onRetry={() => void agentsQ.refetch()} errorMessage={errorMessage(agentsQ.error)} />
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
          // Exists but the active status filter / search excluded everything —
          // offer a way back instead of the misleading "no agents yet" copy.
          <EmptyState
            icon={SearchX}
            title={t("agents.filterEmpty")}
            description={searching ? t("agents.searchNoMatchDesc") : undefined}
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setFilter("ALL");
                  setSearch("");
                }}
              >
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
    // QA-22: the card is a PLAIN div — the row click is a pointer enhancement
    // (same disposition as the leads table, BR-01) — and the TITLE button is
    // the real activation target. No role="button" + nested trigger: the
    // DropdownMenu trigger is no longer interactive-inside-interactive.
    <div
      onClick={onOpen}
      className={cn(
        "group relative flex cursor-pointer flex-col gap-3 rounded-xl border bg-card p-4 transition hover:border-primary/35",
        // DRAFT = work-in-progress — dashed border distinguishes it from live agents.
        agent.status === "DRAFT" && "border-dashed",
      )}
    >
      <div className="flex items-start gap-3">
        <IconChip icon={Icon} size="lg" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold" dir="auto">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpen();
              }}
              className="rounded-sm text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 hover:underline underline-offset-2 decoration-muted-foreground/40"
              aria-label={agent.name}
            >
              {agent.name}
            </button>
          </h3>
          <div className="mt-1.5 flex items-center gap-1.5">
            {/* Status dot + badge — the dot carries the semantic color, the badge the text. */}
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[agent.status] ?? AGENT_DOT[agent.status])} />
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
                  className="size-11 sm:size-9"
                  aria-label={t("common.actions")}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Ellipsis className="size-4" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onSelect={onOpen}>
                  <Pencil className="size-4" aria-hidden />
                  {t("agents.menuOpen")}
                </DropdownMenuItem>
                {agent.status === "ACTIVE" ? (
                  <DropdownMenuItem disabled={toggling} onSelect={() => onToggle("pause")}>
                    <Pause className="size-4" aria-hidden />
                    {t("agents.menuPause")}
                  </DropdownMenuItem>
                ) : null}
                {agent.status === "PAUSED" ? (
                  <DropdownMenuItem disabled={toggling} onSelect={() => onToggle("resume")}>
                    <Play className="size-4" aria-hidden />
                    {t("agents.menuResume")}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem disabled={toggling} onSelect={() => onToggle("duplicate")}>
                  <Copy className="size-4" aria-hidden />
                  {t("agents.menuDuplicate")}
                </DropdownMenuItem>
                {agent.status !== "ARCHIVED" ? (
                  <DropdownMenuItem disabled={toggling} onSelect={() => onToggle("archive")}>
                    <Archive className="size-4" aria-hidden />
                    {t("agents.menuArchive")}
                  </DropdownMenuItem>
                ) : null}
                {canDelete ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={onDelete}>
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
                <span tabIndex={-1} className="inline-block rounded-md">
                  <Button variant="ghost" size="icon" className="size-11 sm:size-9" disabled aria-label={t("common.actions")}>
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

      {/* Footer — purpose chip + one config chip (default language) + created time. */}
      <div className="mt-auto flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <IconChip icon={Icon} size="sm" className="size-6 rounded-md [&_svg]:size-3.5" />
        <Badge variant="secondary" className="text-2xs font-normal">
          {t(agent.defaultLanguage === "en" ? "agents.langEn" : "agents.langAr")}
        </Badge>
        <span className="ms-auto tabular-nums">{t("agents.created", { time: fmtRelative(agent.createdAt, lang) })}</span>
      </div>
      {agent.status === "DRAFT" ? (
        // Passive hint, NOT a CTA — the Rocket + "publish" label read as a
        // button but only opened the card; publishing lives in agent-detail.
        <div className="flex items-center gap-1 text-2xs text-muted-foreground">
          <Rocket className="size-3" aria-hidden />
          {t("agents.draftHint")}
        </div>
      ) : null}
    </div>
  );
}
