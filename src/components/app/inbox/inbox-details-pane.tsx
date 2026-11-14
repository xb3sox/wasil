"use client";
// Inbox pane 3 — details (AI summary, contact, assignment, lead, appointments).
// Presentational: state/queries/mutations live in InboxView and arrive as props.

import * as React from "react";
import type { UseMutationResult, UseQueryResult } from "@tanstack/react-query";
import { errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { fmtDate, fmtDateTime, fmtPreferredTime, fmtRelative } from "@/lib/format";
import type { AppointmentDTO, ConversationDTO, LeadDTO, LeadStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AlertTriangle, ArrowLeft, RotateCcw, Sparkles, UserCheck, UserPlus } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Avatar, ErrRetry, SectionCard, Spinner, StatusBadge } from "@/components/shared/ui-bits";
import { contactTitle } from "./inbox-shared";
import { LeadCreateInline } from "./lead-create-inline";

const LEAD_STATUSES: LeadStatus[] = ["NEW", "QUALIFIED", "CONTACTED", "CONVERTED", "LOST"];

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
  actionMut,
  summaryMut,
  leadCreateMut,
  leadStatusMut,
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
  actionMut: UseMutationResult<
    ConversationDTO,
    Error,
    { id: string; action: "takeover" | "resumeAi" | "resolve" | "assign"; ok: string }
  >;
  summaryMut: UseMutationResult<{ summary: string; at: string }, Error, string>;
  leadCreateMut: UseMutationResult<LeadDTO, Error, { name: string; phone: string; interest: string }>;
  leadStatusMut: UseMutationResult<LeadDTO, Error, { id: string; status: LeadStatus }>;
}) {
  const { t, lang } = useI18n();
  return (
    /* ── Pane 3: details ───────────────────────────────────────────────── */
    <aside
      className={cn(
        // md: details REPLACES the chat pane as a wide sub-view (nothing on
        // md could previously set pane="details" — the info button was
        // md:hidden — so tablet users had no access to contact/lead info).
        "scroll-slim min-h-0 w-full shrink-0 flex-col overflow-y-auto border-s md:w-auto md:min-w-0 md:flex-1 lg:w-80 lg:flex-none",
        pane === "details" ? "flex" : "hidden lg:flex",
      )}
      aria-label={t("inbox.details")}
    >
      <header className="sticky top-0 z-10 flex min-h-14 items-center gap-2 border-b bg-card px-3 py-2">
        <Button
          variant="ghost"
          size="icon"
          className="size-11 lg:hidden sm:size-9"
          onClick={() => setPane("chat")}
          aria-label={t("inbox.backToChat")}
        >
          <ArrowLeft className="flip-rtl" aria-hidden />
        </Button>
        <h2 className="text-sm font-semibold">{t("inbox.details")}</h2>
      </header>

      {!selectedId || !conv ? (
        <p className="p-4 text-sm text-muted-foreground">{t("inbox.detailsIdle")}</p>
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
            {conv.contactPhone && (
              <p className="text-sm text-muted-foreground text-start" dir="ltr">
                {conv.contactPhone}
              </p>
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
              <AlertDescription>{conv.escalationReason}</AlertDescription>
            </Alert>
          )}

          {/* Assignment */}
          <SectionCard title={t("inbox.assignment")} contentClassName="p-4">
            {conv.assignedUserName ? (
              <p className="flex items-center gap-2 text-sm">
                <UserCheck className="size-4 text-primary" aria-hidden />
                {t("inbox.assignedTo", { name: conv.assignedUserName })}
              </p>
            ) : canAgent ? (
              <Button
                size="sm"
                variant="outline"
                disabled={actionMut.isPending}
                onClick={() =>
                  actionMut.mutate({ id: conv.id, action: "assign", ok: t("inbox.toastAssigned") })
                }
              >
                <UserPlus aria-hidden />
                {t("common.assignToMe")}
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">{t("inbox.notAssigned")}</p>
            )}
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
                  <Avatar name={lead.name} size={32} />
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
                    <span>{lead.interest}</span>
                  </div>
                )}
                {canAgent ? (
                  <Select
                    value={lead.status}
                    onValueChange={(v) => leadStatusMut.mutate({ id: lead.id, status: v as LeadStatus })}
                    disabled={leadStatusMut.isPending}
                  >
                    <SelectTrigger size="sm" className="w-full" aria-label={t("biz.leads.colStatus")}>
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
