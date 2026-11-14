"use client";
// Lead details sheet body — self-contained (own state + 3 mutations incl.
// optimistic rollback); remounts per lead via key from the parent.

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtDateTime } from "@/lib/format";
import type { LeadDTO, LeadStatus } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  SheetDescription, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "sonner";
import { Avatar, Spinner, StatusBadge } from "@/components/shared/ui-bits";
import { CalendarClock, MessageSquareText } from "lucide-react";
import { EMAIL_RE, LEAD_STATUSES, PHONE_RE, sourceLabel } from "./leads-shared";

// ── sheet body (remounts per lead via key) ────────────────────────────────────

export function LeadSheetBody({
  lead,
  onOpenConversation,
}: {
  lead: LeadDTO;
  onOpenConversation: (conversationId: string) => void;
}) {
  const { t, lang } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
  const canAgent = can(activeRole, "SUPPORT_AGENT");
  const qc = useQueryClient();

  const [notes, setNotes] = React.useState(lead.notes ?? "");
  // Local status mirror: the sheet lead is a snapshot (so filter changes can't
  // close the sheet mid-edit), so the Select must track the picked value here
  // instead of waiting for the list refetch.
  const [status, setStatus] = React.useState<LeadStatus>(lead.status);

  // Contact-info editing — the backend PATCH accepts name/phone/email/interest;
  // the sheet previously exposed only status + notes, leaving the rest
  // API-only. Baseline dirty-tracking mirrors the notes editor below.
  const [info, setInfo] = React.useState({
    name: lead.name,
    phone: lead.phone ?? "",
    email: lead.email ?? "",
    interest: lead.interest ?? "",
  });
  const [infoErrors, setInfoErrors] = React.useState<{ phone?: string; email?: string }>({});
  const infoDirty =
    info.name !== lead.name ||
    info.phone !== (lead.phone ?? "") ||
    info.email !== (lead.email ?? "") ||
    info.interest !== (lead.interest ?? "");

  const infoMut = useMutation({
    mutationFn: () =>
      api.leads.update(lead.id, {
        name: info.name.trim(),
        phone: info.phone.trim() || null,
        email: info.email.trim() || null,
        interest: info.interest.trim() || null,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast.success(t("common.success"));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const saveInfo = () => {
    if (!info.name.trim()) return;
    // Same soft checks as the manual-add dialog — filled-but-invalid stays.
    const next: typeof infoErrors = {};
    if (info.email.trim() && !EMAIL_RE.test(info.email.trim())) next.email = t("datafix.emailInvalid");
    if (info.phone.trim() && !PHONE_RE.test(info.phone.trim())) next.phone = t("datafix.phoneInvalid");
    setInfoErrors(next);
    if (next.email || next.phone) return;
    infoMut.mutate();
  };

  const statusMut = useMutation({
    mutationFn: (v: { id: string; status: LeadStatus }) => api.leads.update(v.id, { status: v.status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast.success(t("biz.leads.statusUpdated"));
    },
    onError: (err) => {
      // The Select updated optimistically — roll it back so the sheet doesn't
      // keep showing a status the server rejected (the snapshot lead never
      // re-syncs from the list).
      setStatus(lead.status);
      toast.error(t("common.error"), { description: errorMessage(err) });
    },
  });

  const notesMut = useMutation({
    mutationFn: () => api.leads.update(lead.id, { notes }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast.success(t("biz.leads.notesSaved"));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  return (
    <div className="flex h-full flex-col">
      <SheetHeader>
        <div className="flex items-center gap-3">
          <Avatar name={lead.name} size={44} />
          <div className="min-w-0">
            <SheetTitle className="truncate">{lead.name}</SheetTitle>
            <SheetDescription>
              <Badge variant="outline" className="mt-0.5">
                {sourceLabel(lead, t)}
              </Badge>
            </SheetDescription>
          </div>
        </div>
      </SheetHeader>

      <ScrollArea className="flex-1 [&>[data-slot=scroll-area-viewport]]:overscroll-contain">
        <div className="flex flex-col gap-4 px-4 pb-4">
        <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="lead-edit-name">{t("common.name")}</Label>
            <Input
              id="lead-edit-name"
              value={info.name}
              onChange={(e) => setInfo((s) => ({ ...s, name: e.target.value }))}
              disabled={!canAgent || infoMut.isPending}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="lead-edit-phone">{t("common.phone")}</Label>
            <Input
              id="lead-edit-phone"
              value={info.phone}
              onChange={(e) => {
                setInfo((s) => ({ ...s, phone: e.target.value }));
                if (infoErrors.phone) setInfoErrors((p) => ({ ...p, phone: undefined }));
              }}
              dir="ltr"
              inputMode="tel"
              disabled={!canAgent || infoMut.isPending}
              aria-invalid={!!infoErrors.phone}
            />
            {infoErrors.phone ? (
              <p className="text-xs text-destructive" role="alert">{infoErrors.phone}</p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="lead-edit-email">{t("common.email")}</Label>
            <Input
              id="lead-edit-email"
              value={info.email}
              onChange={(e) => {
                setInfo((s) => ({ ...s, email: e.target.value }));
                if (infoErrors.email) setInfoErrors((p) => ({ ...p, email: undefined }));
              }}
              dir="ltr"
              type="email"
              inputMode="email"
              disabled={!canAgent || infoMut.isPending}
              aria-invalid={!!infoErrors.email}
            />
            {infoErrors.email ? (
              <p className="text-xs text-destructive" role="alert">{infoErrors.email}</p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="lead-edit-interest">{t("biz.leads.interest")}</Label>
            <Input
              id="lead-edit-interest"
              value={info.interest}
              onChange={(e) => setInfo((s) => ({ ...s, interest: e.target.value }))}
              disabled={!canAgent || infoMut.isPending}
            />
          </div>
          <div className="min-w-0 sm:col-span-2">
            <p className="text-xs font-medium text-muted-foreground">{t("biz.leads.colCreated")}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm tabular-nums">
              <CalendarClock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              {fmtDateTime(lead.createdAt, lang)}
            </p>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <p className="text-xs font-medium text-muted-foreground">{t("biz.leads.colAssignee")}</p>
            <p className="mt-0.5 text-sm">{lead.assignedUserName ?? "—"}</p>
          </div>
          {canAgent ? (
            <div className="sm:col-span-2">
              <Button
                size="sm"
                onClick={saveInfo}
                disabled={infoMut.isPending || !infoDirty || !info.name.trim()}
              >
                {infoMut.isPending ? <Spinner className="size-4" /> : null}
                {t("common.save")}
              </Button>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-muted-foreground">{t("biz.leads.colStatus")}</p>
          {canAgent ? (
            <Select
              value={status}
              onValueChange={(v) => {
                setStatus(v as LeadStatus);
                statusMut.mutate({ id: lead.id, status: v as LeadStatus });
              }}
              disabled={statusMut.isPending}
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
            <div>
              <StatusBadge status={lead.status} />
            </div>
          )}
        </div>

        <Separator />

        <div className="flex flex-col gap-2">
          <Label htmlFor="lead-notes">
            {t("biz.leads.notes")}
          </Label>
          <Textarea
            id="lead-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t("biz.leads.notesPh")}
            rows={4}
            disabled={!canAgent}
          />
          {canAgent && (
            <Button
              size="sm"
              onClick={() => notesMut.mutate()}
              disabled={notesMut.isPending || notes === (lead.notes ?? "")}
            >
              {t("biz.leads.saveNotes")}
            </Button>
          )}
        </div>
      </div>
      </ScrollArea>

      {lead.conversationId && (
        <div className="border-t p-4">
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => onOpenConversation(lead.conversationId as string)}
          >
            <MessageSquareText className="flip-rtl" aria-hidden />
            {t("biz.leads.openConversation")}
          </Button>
        </div>
      )}
    </div>
  );
}
