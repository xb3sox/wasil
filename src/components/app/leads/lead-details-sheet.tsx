"use client";
// Lead details sheet — self-contained and SELF-GUARDING: the Sheet wrapper,
// dirty tracking and the discard-changes confirm live here so every close path
// (X button, Esc, overlay click) asks before dropping unsaved edits. Remounts
// per lead via key from the parent.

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
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { toast } from "sonner";
import { Avatar, Spinner, StatusBadge, destructiveDialogAction } from "@/components/shared/ui-bits";
import { CalendarClock, MessageSquareText } from "lucide-react";
import { EMAIL_RE, LEAD_STATUSES, PHONE_RE, sourceLabel } from "./leads-shared";

// ── sheet body (remounts per lead via key) ────────────────────────────────────

export function LeadSheetBody({
  lead,
  onClose,
  onOpenConversation,
}: {
  lead: LeadDTO;
  /** Discard-and-close — only called once the user confirms or nothing is dirty. */
  onClose: () => void;
  onOpenConversation: (conversationId: string) => void;
}) {
  const { t, lang, dir } = useI18n();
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
  // Last-persisted baseline — dirty tracking compares against it, NOT the
  // snapshot lead: after a successful save the guard must not keep claiming
  // there are unsaved edits (the sheet's `lead` prop never re-syncs).
  const [savedInfo, setSavedInfo] = React.useState({
    name: lead.name,
    phone: lead.phone ?? "",
    email: lead.email ?? "",
    interest: lead.interest ?? "",
  });
  const [savedNotes, setSavedNotes] = React.useState(lead.notes ?? "");
  const [infoErrors, setInfoErrors] = React.useState<{ name?: string; phone?: string; email?: string }>({});
  const infoDirty =
    info.name !== savedInfo.name ||
    info.phone !== savedInfo.phone ||
    info.email !== savedInfo.email ||
    info.interest !== savedInfo.interest;
  const notesDirty = notes !== savedNotes;

  // Self-guard: with unsaved edits (info or notes), a close request opens the
  // discard confirm instead of silently dropping the draft.
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);
  const requestClose = () => {
    if (infoDirty || notesDirty) setConfirmDiscard(true);
    else onClose();
  };

  const infoMut = useMutation({
    mutationFn: () =>
      api.leads.update(lead.id, {
        name: info.name.trim(),
        phone: info.phone.trim() || null,
        email: info.email.trim() || null,
        interest: info.interest.trim() || null,
      }),
    onSuccess: () => {
      // Adopt the persisted values as the new dirty baseline before the toast.
      setSavedInfo({
        name: info.name.trim(),
        phone: info.phone.trim() || "",
        email: info.email.trim() || "",
        interest: info.interest.trim() || "",
      });
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast.success(t("common.success"));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const saveInfo = () => {
    // Name required — inline error on the Field (same copy as the add dialog).
    if (!info.name.trim()) {
      setInfoErrors((p) => ({ ...p, name: t("datafix.nameRequired") }));
      return;
    }
    // Same soft checks as the manual-add dialog — filled-but-invalid stays.
    const next: typeof infoErrors = {};
    if (info.email.trim() && !EMAIL_RE.test(info.email.trim())) next.email = t("datafix.emailInvalid");
    if (info.phone.trim() && !PHONE_RE.test(info.phone.trim())) next.phone = t("datafix.phoneInvalid");
    setInfoErrors((p) => ({ ...p, name: undefined, ...next }));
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
      setSavedNotes(notes);
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast.success(t("biz.leads.notesSaved"));
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  return (
    <Sheet open onOpenChange={(o) => { if (!o) requestClose(); }}>
      <SheetContent
        side={dir === "rtl" ? "left" : "right"}
        className="scroll-slim w-full overflow-y-auto sm:max-w-sm"
      >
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
              {/* Contact info — Field grammar, single column (the sm:max-w-sm
                  sheet is too narrow for a phone/email side-by-side pair). */}
              <FieldGroup className="gap-3 rounded-xl border bg-card p-4">
                <Field data-invalid={!!infoErrors.name}>
                  <FieldLabel htmlFor="lead-edit-name">{t("common.name")}</FieldLabel>
                  <Input
                    id="lead-edit-name"
                    value={info.name}
                    onChange={(e) => {
                      setInfo((s) => ({ ...s, name: e.target.value }));
                      if (infoErrors.name) setInfoErrors((p) => ({ ...p, name: undefined }));
                    }}
                    autoComplete="name"
                    disabled={!canAgent || infoMut.isPending}
                    aria-invalid={!!infoErrors.name}
                    aria-describedby={infoErrors.name ? "lead-edit-name-error" : undefined}
                  />
                  {infoErrors.name ? (
                    <FieldError id="lead-edit-name-error">{infoErrors.name}</FieldError>
                  ) : null}
                </Field>
                <Field data-invalid={!!infoErrors.phone}>
                  <FieldLabel htmlFor="lead-edit-phone">{t("common.phone")}</FieldLabel>
                  <Input
                    id="lead-edit-phone"
                    value={info.phone}
                    onChange={(e) => {
                      setInfo((s) => ({ ...s, phone: e.target.value }));
                      if (infoErrors.phone) setInfoErrors((p) => ({ ...p, phone: undefined }));
                    }}
                    dir="ltr"
                    inputMode="tel"
                    autoComplete="tel"
                    disabled={!canAgent || infoMut.isPending}
                    aria-invalid={!!infoErrors.phone}
                    aria-describedby={infoErrors.phone ? "lead-edit-phone-error" : undefined}
                  />
                  {infoErrors.phone ? (
                    <FieldError id="lead-edit-phone-error">{infoErrors.phone}</FieldError>
                  ) : null}
                </Field>
                <Field data-invalid={!!infoErrors.email}>
                  <FieldLabel htmlFor="lead-edit-email">{t("common.email")}</FieldLabel>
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
                    autoComplete="email"
                    disabled={!canAgent || infoMut.isPending}
                    aria-invalid={!!infoErrors.email}
                    aria-describedby={infoErrors.email ? "lead-edit-email-error" : undefined}
                  />
                  {infoErrors.email ? (
                    <FieldError id="lead-edit-email-error">{infoErrors.email}</FieldError>
                  ) : null}
                </Field>
                <Field>
                  <FieldLabel htmlFor="lead-edit-interest">{t("biz.leads.interest")}</FieldLabel>
                  <Input
                    id="lead-edit-interest"
                    value={info.interest}
                    onChange={(e) => setInfo((s) => ({ ...s, interest: e.target.value }))}
                    disabled={!canAgent || infoMut.isPending}
                  />
                </Field>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted-foreground">{t("biz.leads.colCreated")}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-sm tabular-nums">
                    <CalendarClock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    {fmtDateTime(lead.createdAt, lang)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted-foreground">{t("biz.leads.colAssignee")}</p>
                  <p className="mt-0.5 text-sm">{lead.assignedUserName ?? "—"}</p>
                </div>
                {canAgent ? (
                  <Button
                    size="sm"
                    className="min-h-11 self-start sm:min-h-8"
                    onClick={saveInfo}
                    disabled={infoMut.isPending || !infoDirty || !info.name.trim()}
                  >
                    {infoMut.isPending ? <Spinner className="size-4" /> : null}
                    {t("common.save")}
                  </Button>
                ) : null}
              </FieldGroup>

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
                <p className="text-xs font-medium text-muted-foreground">{t("biz.leads.notes")}</p>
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
                    className="min-h-11 self-start sm:min-h-8"
                    onClick={() => notesMut.mutate()}
                    disabled={notesMut.isPending || !notesDirty}
                  >
                    {notesMut.isPending ? <Spinner className="size-4" /> : null}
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

        {/* Discard-changes guard — destructive confirm mirrors the delete flow. */}
        <AlertDialog
          open={confirmDiscard}
          onOpenChange={(o) => {
            if (!o) setConfirmDiscard(false);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("datafix.discardTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{t("datafix.discardDesc")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setConfirmDiscard(false)}>{t("common.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                className={destructiveDialogAction}
                onClick={(e) => {
                  e.preventDefault();
                  setConfirmDiscard(false);
                  onClose();
                }}
              >
                {t("datafix.discardAction")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}
