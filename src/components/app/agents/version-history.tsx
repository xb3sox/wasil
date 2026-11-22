"use client";
// VersionHistory — header button + dialog: published-version list, live-config
// diff, and rollback with confirmation (ISSUE-124). Rollout laws:
// - versions only move forward — restoring mints a NEW version (the confirm
//   copy says so, so users know "undo the undo" is always possible);
// - the diff is computed client-side by the pure `diffAgentConfigs` (same
//   function the rollback route uses as its no-op guard — one law, two sides);
// - viewing is open to everyone who can open the agent (AGENT_MANAGER+ by the
//   API gate); the restore button additionally honors the canManage prop.
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { fmtDateTime } from "@/lib/format";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ErrRetry, Spinner, destructiveDialogAction } from "@/components/shared/ui-bits";
import { diffAgentConfigs, type AgentConfigField, type AgentFieldDiff } from "@/lib/agent-diff";
import type { AgentDTO } from "@/lib/types";
import { ArrowRight, History, RotateCcw } from "lucide-react";

/** Field key → existing i18n label (reuse; no duplicate labels). */
const FIELD_LABEL_KEYS: Record<AgentConfigField, string> = {
  name: "agents.setName",
  description: "agents.setDesc",
  purpose: "agents.setPurpose",
  defaultLanguage: "agents.insLanguage",
  tone: "agents.insTone",
  responseLength: "agents.insLength",
  temperature: "agents.insTemp",
  model: "agents.vhModel",
  greeting: "agents.insGreeting",
  instructions: "agents.insInstructions",
  escalationRules: "agents.insEscalation",
  allowedOrigins: "agents.originsTitle",
  usageLimitMessages: "agents.setUsageLimit",
  actions: "agents.actTitle",
  widgetConfig: "agents.vhWidget",
  dataCapture: "agents.vhDataCapture",
  businessHours: "agents.bhTitle", // ISSUE-127 C2 — same label as the settings section
};

/** Enum fields render as translated value labels, never raw codes. */
function enumValueLabel(field: AgentConfigField, value: unknown, t: (k: string, v?: Record<string, string | number>) => string): string | null {
  let key: string | null = null;
  if (field === "purpose" && typeof value === "string") key = `agents.purpose${value}`;
  else if (field === "tone" && typeof value === "string") key = `agents.tone${value}`;
  else if (field === "responseLength" && typeof value === "string") key = `agents.rl${value}`;
  else if (field === "defaultLanguage" && value === "ar") key = "agents.langAr";
  else if (field === "defaultLanguage" && value === "en") key = "agents.langEn";
  if (!key) return null;
  const label = t(key);
  // Missing key degrades to the raw key string — fall back to the raw value.
  return label === key ? null : label;
}

export function VersionHistory({ agent, canManage, invalidate }: {
  agent: AgentDTO;
  canManage: boolean;
  invalidate: () => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <History aria-hidden />
          {t("agents.vhButton")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("agents.vhTitle")}</DialogTitle>
          <DialogDescription>{t("agents.vhDesc")}</DialogDescription>
        </DialogHeader>
        {/* Radix unmounts closed dialog content — the body (and its queries)
            only exist while the history is actually open. */}
        {open ? <VersionHistoryBody agent={agent} canManage={canManage} invalidate={invalidate} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function VersionHistoryBody({ agent, canManage, invalidate }: {
  agent: AgentDTO;
  canManage: boolean;
  invalidate: () => void;
}) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();

  const versionsQ = useQuery({
    queryKey: ["agent-versions", agent.id],
    queryFn: () => api.agents.versions(agent.id),
  });
  // Stable list reference — the auto-select effect depends on it and a fresh
  // `?? []` per render would trip exhaustive-deps.
  const list = React.useMemo(() => versionsQ.data ?? [], [versionsQ.data]);

  // Selected snapshot — defaults to the latest once the list resolves.
  const [selected, setSelected] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (selected === null && list.length > 0) setSelected(list[0].version);
  }, [selected, list]);

  const snapshotQ = useQuery({
    queryKey: ["agent-version", agent.id, selected],
    queryFn: () => api.agents.version(agent.id, selected as number),
    enabled: selected != null,
    staleTime: 60_000,
  });

  // from = live agent, to = published snapshot ("what restoring changes").
  const diff = React.useMemo(
    () => (snapshotQ.data ? diffAgentConfigs(agent, snapshotQ.data) : []),
    [agent, snapshotQ.data],
  );
  const isLatest = selected != null && list.length > 0 && selected === list[0].version;

  const [confirmV, setConfirmV] = React.useState<number | null>(null);
  const rollbackMut = useMutation({
    mutationFn: (v: number) => api.agents.rollback(agent.id, v),
    onSuccess: (_d, v) => {
      invalidate();
      qc.invalidateQueries({ queryKey: ["agent-versions", agent.id] });
      qc.invalidateQueries({ queryKey: ["agent-version", agent.id] });
      toast.success(t("agents.vhRollbackToast", { version: v }));
      setConfirmV(null);
      // Re-select the new latest (the rollback's minted version).
      setSelected(null);
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  return (
    <div className="flex max-h-[70vh] flex-col gap-4 overflow-hidden">
      {/* ── Version list ─────────────────────────────────────────── */}
      {versionsQ.isLoading ? (
        <div className="flex flex-col gap-2" role="status" aria-busy="true">
          <Skeleton className="h-11 w-full rounded-lg" />
          <Skeleton className="h-11 w-full rounded-lg" />
        </div>
      ) : versionsQ.isError ? (
        <ErrRetry onRetry={() => void versionsQ.refetch()} errorMessage={errorMessage(versionsQ.error)} />
      ) : list.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          {t("agents.vhEmpty")}
        </p>
      ) : (
        <div
          role="listbox"
          aria-label={t("agents.vhTitle")}
          className="scroll-slim -mx-1 flex max-h-44 flex-col gap-1 overflow-y-auto px-1"
        >
          {list.map((v) => (
            <button
              key={v.version}
              type="button"
              role="option"
              aria-selected={selected === v.version}
              onClick={() => setSelected(v.version)}
              className={`flex min-h-11 items-center gap-3 rounded-lg border px-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
                selected === v.version ? "border-primary/40 bg-primary/5" : "border-transparent hover:bg-muted/60"
              }`}
            >
              <span dir="ltr" className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-2xs text-muted-foreground">
                v{v.version}
              </span>
              <span className="text-xs text-muted-foreground">{fmtDateTime(v.publishedAt, lang)}</span>
              {v.version === list[0].version ? (
                <span className="ms-auto rounded-full bg-primary/10 px-2 py-0.5 text-2xs font-medium text-primary">
                  {t("agents.vhCurrent")}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      )}

      {/* ── Diff vs current setup ────────────────────────────────── */}
      {selected != null ? (
        <section aria-label={t("agents.vhDiffTitle")} className="flex min-h-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">
              {t("agents.vhDiffTitle")} · <span dir="ltr" className="font-mono text-xs">v{selected}</span>
            </h3>
            {isLatest && diff.length > 0 ? (
              <span className="rounded-full bg-warning/10 px-2 py-0.5 text-2xs font-medium text-warning">
                {t("agents.vhUnpublished")}
              </span>
            ) : null}
          </div>

          {snapshotQ.isLoading ? (
            <div className="flex flex-col gap-2" role="status" aria-busy="true">
              <Skeleton className="h-16 w-full rounded-lg" />
              <Skeleton className="h-16 w-full rounded-lg" />
            </div>
          ) : snapshotQ.isError ? (
            <ErrRetry onRetry={() => void snapshotQ.refetch()} errorMessage={errorMessage(snapshotQ.error)} />
          ) : diff.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              {t("agents.vhNoDiff")}
            </p>
          ) : (
            <div className="scroll-slim flex flex-col gap-2 overflow-y-auto pe-1">
              {diff.map((d) => (
                <DiffRow key={d.field} diff={d} />
              ))}
            </div>
          )}

          {canManage && diff.length > 0 ? (
            <Button
              size="sm"
              className="self-start"
              disabled={rollbackMut.isPending}
              onClick={() => setConfirmV(selected)}
            >
              {rollbackMut.isPending ? <Spinner /> : <RotateCcw aria-hidden />}
              {t("agents.vhRollback", { version: selected })}
            </Button>
          ) : null}
        </section>
      ) : null}

      {/* ── Rollback confirmation ────────────────────────────────── */}
      <AlertDialog open={confirmV !== null} onOpenChange={(o) => { if (!o) setConfirmV(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("agents.vhRollbackConfirmTitle", { version: confirmV ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("agents.vhRollbackConfirmDesc", { version: confirmV ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className={destructiveDialogAction}
              disabled={rollbackMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (confirmV != null) rollbackMut.mutate(confirmV);
              }}
            >
              {rollbackMut.isPending ? <Spinner /> : null}
              {t("agents.vhRollback", { version: confirmV ?? "" })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** One changed field: label + current value → snapshot value. */
function DiffRow({ diff }: { diff: AgentFieldDiff }) {
  const { t } = useI18n();
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="mb-2 text-2xs font-medium uppercase tracking-wide text-muted-foreground rtl:tracking-normal">
        {t(FIELD_LABEL_KEYS[diff.field])}
      </div>
      <div className="grid items-start gap-2 sm:grid-cols-[1fr_auto_1fr]">
        <div className="min-w-0 rounded-md bg-muted/60 p-2">
          <DiffValue field={diff.field} value={diff.from} />
        </div>
        <ArrowRight className="flip-rtl mx-auto my-1 size-3.5 shrink-0 text-muted-foreground sm:my-auto" aria-hidden />
        <div className="min-w-0 rounded-md border border-primary/30 bg-primary/5 p-2">
          <DiffValue field={diff.field} value={diff.to} />
        </div>
      </div>
    </div>
  );
}

/** Human rendering of one side of a diff — enums localized, blobs as JSON. */
function DiffValue({ field, value }: { field: AgentConfigField; value: unknown }) {
  const { t } = useI18n();
  if (value === null || value === undefined || value === "") {
    return <span className="text-xs text-muted-foreground">—</span>;
  }
  const localized = enumValueLabel(field, value, t);
  if (localized) return <span dir="auto" className="text-xs">{localized}</span>;
  if (typeof value === "object") {
    const empty =
      (Array.isArray(value) && value.length === 0) ||
      (!Array.isArray(value) && Object.keys(value as Record<string, unknown>).length === 0);
    if (empty) return <span className="text-xs text-muted-foreground">—</span>;
    return (
      <pre dir="ltr" className="scroll-slim max-h-40 overflow-auto rounded-md bg-muted/40 p-2 font-mono text-2xs leading-relaxed">
        {JSON.stringify(value, null, 2)}
      </pre>
    );
  }
  return <span dir="auto" className="whitespace-pre-wrap text-xs">{String(value)}</span>;
}
