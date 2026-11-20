"use client";
// Inbox pane 3 — details (AI summary, contact, assignment, priority, labels,
// lead, appointments). Presentational: state/queries/mutations live in
// InboxView and arrive as props.

import * as React from "react";
import type { UseMutationResult, UseQueryResult } from "@tanstack/react-query";
import { errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { fmtDate, fmtDateTime, fmtPreferredTime, fmtRelative } from "@/lib/format";
import type {
  AppointmentDTO, AssigneeDTO, AuthUser, ConversationDTO, LabelColor, LabelDTO, LeadDTO, LeadStatus, Priority,
} from "@/lib/types";
import { LABEL_COLORS, PRIORITIES } from "@/lib/types";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowLeft, Check, Copy, Info, Mail, MessageCircle, Phone, Plus, RotateCcw, Sparkles,
  Tag, Trash2, UserCheck, UserPlus, X,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Avatar, EmptyState, ErrRetry, SectionCard, Spinner, StatusBadge } from "@/components/shared/ui-bits";
import { contactTitle, labelDotStyle, labelStyle } from "./inbox-shared";
import { LeadCreateInline } from "./lead-create-inline";

const LEAD_STATUSES: LeadStatus[] = ["NEW", "QUALIFIED", "CONTACTED", "CONVERTED", "LOST"];

/** i18n key for a label color's display name (a11y on the swatch buttons). */
function colorNameKey(color: LabelColor): string {
  const pascal = color === "chart-1" ? "Chart1" : color === "chart-3" ? "Chart3" : color === "chart-5" ? "Chart5" : color.charAt(0).toUpperCase() + color.slice(1);
  return `inbox.labelColor${pascal}`;
}

export function InboxDetailsPane({
  pane,
  setPane,
  selectedId,
  conv,
  lead,
  convAppts,
  leadsQ,
  apptsQ,
  canAgent,
  canManager,
  actionMut,
  summaryMut,
  leadCreateMut,
  leadStatusMut,
  metaMut,
  labels,
  labelCreateMut,
  labelDeleteMut,
  assignees,
  me,
}: {
  pane: "list" | "chat" | "details";
  setPane: (p: "list" | "chat" | "details") => void;
  selectedId: string | null;
  conv: ConversationDTO | null;
  lead: LeadDTO | null;
  convAppts: AppointmentDTO[];
  leadsQ: UseQueryResult<LeadDTO[], Error>;
  apptsQ: UseQueryResult<AppointmentDTO[], Error>;
  canAgent: boolean;
  canManager: boolean;
  actionMut: UseMutationResult<
    ConversationDTO,
    Error,
    { id: string; action: "takeover" | "resumeAi" | "resolve" | "assign"; ok: string }
  >;
  summaryMut: UseMutationResult<{ summary: string; at: string }, Error, string>;
  leadCreateMut: UseMutationResult<LeadDTO, Error, { name: string; phone: string; interest: string }>;
  leadStatusMut: UseMutationResult<LeadDTO, Error, { id: string; status: LeadStatus }>;
  metaMut: UseMutationResult<
    ConversationDTO,
    Error,
    { id: string; data: { priority?: Priority; assignedUserId?: string | null; labelIds?: string[] }; ok: string }
  >;
  labels: LabelDTO[];
  labelCreateMut: UseMutationResult<LabelDTO, Error, { name: string; color: LabelColor }>;
  labelDeleteMut: UseMutationResult<{ ok: true }, Error, string>;
  assignees: AssigneeDTO[];
  me: AuthUser | null;
}) {
  const { t, lang } = useI18n();

  // WAVE-D: clipboard helper for contact values — one toast copy for all.
  const copyValue = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t("chat.copiedMessage"));
    } catch {
      /* clipboard unavailable — stay silent */
    }
  };

  // WhatsApp deep link digits (wa.me accepts international digits only).
  const waDigits = conv?.contactPhone ? conv.contactPhone.replace(/\D/g, "") : "";
  // Touch targets (final-audit fix): 44px on mobile per the project red
  // line, compact again from sm: up — ghost icon buttons are visually just the
  // glyph, so only the invisible hit box grows.
  const copyBtnCls =
    "size-11 shrink-0 text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-7";

  const priority = conv?.priority ?? "NORMAL";
  const appliedIds = React.useMemo(
    () => new Set((conv?.labels ?? []).map((l) => l.id)),
    [conv?.labels],
  );
  const labelsBusy = metaMut.isPending && metaMut.variables?.id === conv?.id && !!metaMut.variables?.data.labelIds;

  return (
    /* ── Pane 3: details ───────────────────────────────────────────────── */
    <aside
      className={cn(
        // md: details REPLACES the chat pane as a wide sub-view (nothing on
        // md could previously set pane="details" — the info button was
        // md:hidden — so tablet users had no access to contact/lead info).
        // ISSUE-095: the persistent third column needs ≥xl — at lg (1024–1279)
        // list(320)+details(320) left the chat pane ~100px wide, and even at
        // 1280 the chat header overflowed 54px UNDER this pane (actions
        // painted beneath it, contact title collapsed to 0). Below xl the
        // existing sub-view pattern keeps details reachable via the ⋯ menu.
        "scroll-slim min-h-0 w-full shrink-0 flex-col overflow-y-auto border-s md:w-auto md:min-w-0 md:flex-1 xl:w-80 xl:flex-none",
        pane === "details" ? "flex" : "hidden xl:flex",
      )}
      aria-label={t("inbox.details")}
    >
      <header className="sticky top-0 z-10 flex min-h-14 items-center gap-2 border-b bg-card px-3 py-2">
        <Button
          variant="ghost"
          size="icon"
          className="size-11 xl:hidden"
          onClick={() => setPane("chat")}
          aria-label={t("inbox.backToChat")}
        >
          <ArrowLeft className="flip-rtl" aria-hidden />
        </Button>
        <h2 className="text-sm font-semibold">{t("inbox.details")}</h2>
      </header>

      {!selectedId || !conv ? (
        // WAVE-D: structured compact empty state replaces the bare paragraph.
        <div className="flex flex-1 items-center justify-center p-4">
          <EmptyState compact icon={Info} title={t("inbox.detailsIdle")} />
        </div>
      ) : (
        <div className="flex flex-col gap-4 p-4">
          {/* AI summary — staff-only pane; rendered only once the backend has
              generated a summary (auto-generated on takeover). */}
          {conv.aiSummary ? (
            <SectionCard
              title={t("inbox.aiSummary")}
              actions={
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 text-muted-foreground hover:text-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-9"
                      disabled={summaryMut.isPending && summaryMut.variables === conv.id}
                      onClick={() => summaryMut.mutate(conv.id)}
                      aria-label={t("inbox.aiSummaryRefresh")}
                    >
                      {summaryMut.isPending && summaryMut.variables === conv.id ? (
                        <Spinner className="size-3.5" />
                      ) : (
                        <RotateCcw className="size-3.5" aria-hidden />
                      )}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t("inbox.aiSummaryRefresh")}</TooltipContent>
                </Tooltip>
              }
            >
              <div className="flex flex-col gap-1.5">
                <p className="max-h-40 scroll-slim overflow-y-auto whitespace-pre-wrap text-start text-sm leading-relaxed">
                  {conv.aiSummary}
                </p>
                {conv.aiSummaryAt ? (
                  <p className="flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
                    <Sparkles className="size-3.5 shrink-0 text-primary" aria-hidden />
                    {fmtRelative(conv.aiSummaryAt, lang)}
                  </p>
                ) : null}
              </div>
            </SectionCard>
          ) : null}

          {/* Contact */}
          <SectionCard title={t("inbox.contact")} contentClassName="flex flex-col gap-2 p-4">
            <p className="text-sm font-semibold">{contactTitle(conv, t("inbox.guest"))}</p>
            {conv.contactEmail && (
              <div className="flex items-center gap-1" dir="ltr">
                <a
                  href={`mailto:${conv.contactEmail}`}
                  className="flex min-w-0 items-center gap-1.5 text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <Mail className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{conv.contactEmail}</span>
                </a>
                <Button
                  variant="ghost"
                  size="icon"
                  className={copyBtnCls}
                  onClick={() => void copyValue(conv.contactEmail!)}
                  aria-label={t("chat.copyMessage")}
                  title={t("chat.copyMessage")}
                >
                  <Copy className="size-3.5" aria-hidden />
                </Button>
              </div>
            )}
            {conv.contactPhone && (
              <div className="flex items-center gap-1" dir="ltr">
                <a
                  href={`tel:${conv.contactPhone}`}
                  className="flex min-w-0 items-center gap-1.5 text-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <Phone className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{conv.contactPhone}</span>
                </a>
                {/* WhatsApp deep link — only when the digits are plausible. */}
                {waDigits.length >= 8 && (
                  <a
                    href={`https://wa.me/${waDigits}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex size-11 shrink-0 items-center justify-center rounded-lg text-success transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-7"
                    aria-label="WhatsApp"
                    title="WhatsApp"
                  >
                    <MessageCircle className="size-3.5" aria-hidden />
                  </a>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className={copyBtnCls}
                  onClick={() => void copyValue(conv.contactPhone!)}
                  aria-label={t("chat.copyMessage")}
                  title={t("chat.copyMessage")}
                >
                  <Copy className="size-3.5" aria-hidden />
                </Button>
              </div>
            )}
            <div className="text-xs text-muted-foreground tabular-nums">
              <span className="font-medium">{t("inbox.contactCreated")}: </span>
              {fmtDateTime(conv.createdAt, lang)}
            </div>
          </SectionCard>

          {/* Escalation reason */}
          {conv.escalationReason && (
            <Alert variant="destructive">
              <AlertTriangle />
              <AlertTitle>{t("inbox.escalationReason")}</AlertTitle>
              {/* WAVE-D: free-text reasons are mixed-direction — auto wins. */}
              <AlertDescription dir="auto">{conv.escalationReason}</AlertDescription>
            </Alert>
          )}

          {/* Assignment — ISSUE-122: assign-to-member + unassign. The
              assign-to-me quick button stays (one tap for the common case);
              the Select covers everyone else, including "(you)". */}
          <SectionCard title={t("inbox.assignment")} contentClassName="flex flex-col gap-2 p-4">
            {conv.assignedUserName ? (
              <p className="flex items-center gap-2 text-sm">
                <UserCheck className="size-4 text-primary" aria-hidden />
                {t("inbox.assignedTo", { name: conv.assignedUserName })}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">{t("inbox.notAssigned")}</p>
            )}
            {canAgent ? (
              <div className="flex items-center gap-2">
                {!conv.assignedUserName && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0"
                    disabled={actionMut.isPending}
                    onClick={() =>
                      actionMut.mutate({ id: conv.id, action: "assign", ok: t("inbox.toastAssigned") })
                    }
                  >
                    <UserPlus aria-hidden />
                    {t("common.assignToMe")}
                  </Button>
                )}
                <Select
                  // A stale assignee (left the org / demoted to VIEWER) is not
                  // in the candidates list — synthesize their option so the
                  // Select still renders the current truth instead of blank.
                  value={conv.assignedUserId ?? "__none__"}
                  onValueChange={(v) => {
                    const next = v === "__none__" ? null : v;
                    const name =
                      next === null
                        ? null
                        : assignees.find((a) => a.id === next)?.name ??
                          (next === conv.assignedUserId ? conv.assignedUserName ?? "" : "");
                    metaMut.mutate({
                      id: conv.id,
                      data: { assignedUserId: next },
                      ok:
                        next === null
                          ? t("inbox.toastUnassigned")
                          : t("inbox.toastAssignedTo", { name: name || "" }),
                    });
                  }}
                  disabled={metaMut.isPending}
                >
                  <SelectTrigger size="sm" className="w-full" aria-label={t("inbox.assignTo")}>
                    {metaMut.isPending &&
                    metaMut.variables?.id === conv.id &&
                    "assignedUserId" in metaMut.variables.data ? (
                      <Spinner className="size-3" />
                    ) : null}
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">{t("inbox.notAssigned")}</SelectItem>
                    {(assignees.some((a) => a.id === conv.assignedUserId) || !conv.assignedUserId
                      ? assignees
                      : [
                          { id: conv.assignedUserId, name: conv.assignedUserName ?? "" },
                          ...assignees,
                        ]
                    ).map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                        {a.id === me?.id ? <span className="text-muted-foreground"> {t("inbox.meSuffix")}</span> : null}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </SectionCard>

          {/* Priority — ISSUE-122 */}
          <SectionCard title={t("inbox.filterPriority")} contentClassName="p-4">
            {canAgent ? (
              <Select
                value={priority}
                onValueChange={(v) =>
                  metaMut.mutate({
                    id: conv.id,
                    data: { priority: v as Priority },
                    ok: t("inbox.toastPrioritySet"),
                  })
                }
                disabled={metaMut.isPending}
              >
                <SelectTrigger size="sm" className="w-full" aria-label={t("inbox.filterPriority")}>
                  {metaMut.isPending &&
                  metaMut.variables?.id === conv.id &&
                  "priority" in metaMut.variables.data ? (
                    <Spinner className="size-3" />
                  ) : null}
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {t(`priority.${p}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p className="text-sm">{t(`priority.${priority}`)}</p>
            )}
          </SectionCard>

          {/* Labels — ISSUE-122: applied chips (one-tap remove) + picker
              popover (toggle apply + create + manager delete). */}
          <SectionCard title={t("inbox.labelsSection")} contentClassName="flex flex-col gap-2 p-4">
            {conv.labels && conv.labels.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {conv.labels.map((l) => (
                  <span
                    key={l.id}
                    className={cn(
                      "inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-xs font-medium sm:min-h-7",
                      !canAgent && "pe-2",
                    )}
                    style={labelStyle(l.color)}
                  >
                    {canAgent ? (
                      <button
                        type="button"
                        className="-me-1 inline-flex size-11 items-center justify-center rounded-full opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:-me-0.5 sm:size-6"
                        disabled={labelsBusy}
                        aria-label={`${t("inbox.labelDelete")}: ${l.name}`}
                        title={t("inbox.labelDelete")}
                        onClick={() =>
                          metaMut.mutate({
                            id: conv.id,
                            data: { labelIds: (conv.labels ?? []).filter((x) => x.id !== l.id).map((x) => x.id) },
                            ok: t("inbox.toastLabelsSet"),
                          })
                        }
                      >
                        <X className="size-3" aria-hidden />
                      </button>
                    ) : null}
                    {l.name}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t("inbox.labelsNone")}</p>
            )}
            {canAgent ? (
              <LabelPicker
                labels={labels}
                appliedIds={appliedIds}
                canManager={canManager}
                busy={labelsBusy || labelCreateMut.isPending || labelDeleteMut.isPending}
                onToggle={(labelId, nextIds) =>
                  metaMut.mutate({ id: conv.id, data: { labelIds: nextIds }, ok: t("inbox.toastLabelsSet") })
                }
                onCreate={(v) => labelCreateMut.mutate(v)}
                onDelete={(id) => labelDeleteMut.mutate(id)}
              />
            ) : null}
          </SectionCard>

          {/* Lead */}
          <SectionCard title={t("inbox.leadSection")} contentClassName="p-4">
            {leadsQ.isLoading ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : leadsQ.isError ? (
              // DS-03 rule: query-level failure renders the shared ErrRetry
              // (compact — details pane card).
              <ErrRetry
                onRetry={() => void leadsQ.refetch()}
                errorMessage={errorMessage(leadsQ.error)}
                className="px-4 py-6"
              />
            ) : lead ? (
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  {/* WAVE-D: same contactTitle + id-seed as the conversation
                      avatar (list row + chat header) → identical
                      deterministic color per conversation. */}
                  <Avatar name={contactTitle(conv, t("inbox.guest"))} size={32} seed={conv.id} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{lead.name}</p>
                    {lead.phone && (
                      <p className="text-xs text-muted-foreground text-start" dir="ltr">
                        {lead.phone}
                      </p>
                    )}
                  </div>
                </div>
                {lead.interest && (
                  <div className="text-xs">
                    <span className="font-medium text-muted-foreground">{t("inbox.leadInterest")}: </span>
                    <span dir="auto">{lead.interest}</span>
                  </div>
                )}
                {canAgent ? (
                  <Select
                    value={lead.status}
                    onValueChange={(v) => leadStatusMut.mutate({ id: lead.id, status: v as LeadStatus })}
                    disabled={leadStatusMut.isPending}
                  >
                    <SelectTrigger size="sm" className="w-full" aria-label={t("biz.leads.colStatus")}>
                      {/* WAVE-D: in-flight status change shows a spinner in the
                          trigger (the Select itself is disabled meanwhile). */}
                      {leadStatusMut.isPending && leadStatusMut.variables?.id === lead.id ? (
                        <Spinner className="size-3" />
                      ) : null}
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LEAD_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {t(`status.${s}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <StatusBadge status={lead.status} />
                )}
              </div>
            ) : canAgent ? (
              <LeadCreateInline
                onCreate={(v) => leadCreateMut.mutateAsync(v)}
                pending={leadCreateMut.isPending}
              />
            ) : (
              <p className="text-sm text-muted-foreground">{t("inbox.leadNone")}</p>
            )}
          </SectionCard>

          {/* Appointment requests */}
          <SectionCard title={t("inbox.apptSection")} contentClassName="p-4">
            {apptsQ.isLoading ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ) : apptsQ.isError ? (
              // DS-03 rule: query-level failure renders the shared ErrRetry
              // (compact — details pane card).
              <ErrRetry
                onRetry={() => void apptsQ.refetch()}
                errorMessage={errorMessage(apptsQ.error)}
                className="px-4 py-6"
              />
            ) : convAppts.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("inbox.apptNone")}</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {convAppts.map((a: AppointmentDTO) => (
                  <li key={a.id} className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{a.service}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {fmtDate(a.preferredDate, lang)} · {fmtPreferredTime(a.preferredTime, lang)}
                        <span className="ms-1">({t("biz.appointments.riyadhTz")})</span>
                      </p>
                    </div>
                    <StatusBadge status={a.status} />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      )}
    </aside>
  );
}

// ── Label picker popover ───────────────────────────────────────────────────

function LabelPicker({
  labels,
  appliedIds,
  canManager,
  busy,
  onToggle,
  onCreate,
  onDelete,
}: {
  labels: LabelDTO[];
  appliedIds: Set<string>;
  canManager: boolean;
  busy: boolean;
  onToggle: (labelId: string, nextIds: string[]) => void;
  onCreate: (v: { name: string; color: LabelColor }) => void;
  onDelete: (id: string) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [color, setColor] = React.useState<LabelColor>("primary");
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);

  const create = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onCreate({ name: trimmed, color });
    setName("");
    setColor("primary");
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setConfirmDeleteId(null);
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="w-full" disabled={busy}>
          <Tag aria-hidden />
          {t("inbox.labelAdd")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3">
        <p className="mb-2 text-sm font-semibold">{t("inbox.labelPickerTitle")}</p>
        {labels.length === 0 ? (
          <p className="mb-2 text-xs text-muted-foreground">{t("inbox.labelEmpty")}</p>
        ) : (
          <ul className="mb-3 flex max-h-44 flex-col gap-0.5 overflow-y-auto scroll-slim">
            {labels.map((l) => {
              const applied = appliedIds.has(l.id);
              return (
                <li key={l.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={applied}
                    disabled={busy}
                    onClick={() =>
                      onToggle(
                        l.id,
                        applied
                          ? [...appliedIds].filter((x) => x !== l.id)
                          : [...appliedIds, l.id],
                      )
                    }
                    className="flex min-h-11 flex-1 items-center gap-2 rounded-md px-2 text-start text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-9"
                  >
                    <span
                      className={cn(
                        "flex size-4 shrink-0 items-center justify-center rounded-[4px] border",
                        applied ? "border-transparent" : "border-muted-foreground/40",
                      )}
                      style={applied ? { backgroundColor: `var(--${l.color}, var(--primary))` } : undefined}
                      aria-hidden
                    >
                      {applied ? <Check className="size-3 text-white" aria-hidden /> : null}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{l.name}</span>
                  </button>
                  {canManager ? (
                    confirmDeleteId === l.id ? (
                      <span className="flex items-center gap-0.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-11 text-destructive hover:bg-destructive/10 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-9"
                          disabled={busy}
                          aria-label={`${t("inbox.labelDelete")}: ${l.name}`}
                          title={t("inbox.labelDeleteConfirm")}
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDelete(l.id);
                          }}
                        >
                          <Check className="size-4" aria-hidden />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-11 text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-9"
                          disabled={busy}
                          aria-label={t("common.cancel")}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          <X className="size-4" aria-hidden />
                        </Button>
                      </span>
                    ) : (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-11 shrink-0 text-muted-foreground hover:text-destructive focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-8"
                        disabled={busy}
                        aria-label={`${t("inbox.labelDelete")}: ${l.name}`}
                        title={t("inbox.labelDelete")}
                        onClick={() => setConfirmDeleteId(l.id)}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </Button>
                    )
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {/* Create form — name + token swatches + button */}
        <div className="flex flex-col gap-2 border-t pt-3">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("inbox.labelNamePh")}
            aria-label={t("inbox.labelNamePh")}
            maxLength={40}
            className="h-9"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                create();
              }
            }}
          />
          <div className="flex items-center gap-1.5" role="group" aria-label={t("inbox.labelColor")}>
            {LABEL_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={color === c}
                aria-label={t(colorNameKey(c))}
                title={t(colorNameKey(c))}
                onClick={() => setColor(c)}
                className={cn(
                  "flex size-11 items-center justify-center rounded-full transition-transform focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:size-8",
                  color === c && "ring-[3px] ring-ring/50",
                )}
              >
                <span
                  className="size-5 rounded-full"
                  style={labelDotStyle(c)}
                  aria-hidden
                />
              </button>
            ))}
          </div>
          <Button size="sm" className="w-full" disabled={busy || !name.trim()} onClick={create}>
            <Plus aria-hidden />
            {name.trim() ? t("inbox.labelCreate") : t("inbox.labelAdd")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
