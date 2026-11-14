"use client";
/* ─────────────────────────── Data & privacy ─────────────────────────── */

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, DatabaseBackup, Download, ShieldCheck, Trash2, X } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { SectionCard, destructiveDialogAction, Spinner } from "@/components/shared/ui-bits";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";

const RETENTION_OPTIONS = [90, 180, 365];

export function DataTab() {
  const { t } = useI18n();
  const activeOrg = useApp((s) => s.activeOrg);
  const activeRole = useApp((s) => s.activeRole);
  const setActiveOrg = useApp((s) => s.setActiveOrg);
  const qc = useQueryClient();
  const isAdmin = can(activeRole, "ADMIN");
  // Server enforces OWNER for org deletion — gating the UI on ADMIN would let
  // non-owners reach an enabled danger zone that always 403s.
  const isOwner = activeRole === "OWNER";
  const [confirmName, setConfirmName] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [dangerOpen, setDangerOpen] = useState(false);

  const update = useMutation({
    mutationFn: (data: Parameters<typeof api.org.update>[0]) => api.org.update(data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["me"] });
      toast.success(t("common.success"), { description: t("st.savedToast") });
      if (res.org) setActiveOrg(res.org, activeRole);
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const exportAll = useMutation({
    mutationFn: () => api.data.exportAll(),
    onSuccess: (res) => {
      const blob = new Blob([res.json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "wasil-export.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(t("common.success"), { description: t("st.exportToast") });
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const deleteAll = useMutation({
    // The typed confirmation AND the session password must be transmitted —
    // the server rejects an empty body with 400 before any role check.
    mutationFn: ({ name, password }: { name: string; password: string }) =>
      api.data.deleteAll(name, password),
    onSuccess: () => {
      toast.success(t("common.success"), { description: t("st.dangerToast") });
      setConfirmName("");
      setConfirmPassword("");
      setDangerOpen(false);
      qc.invalidateQueries();
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  if (!activeOrg) return null;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Retention */}
      <SectionCard title={t("st.retention")}>
        <Field className="max-w-xs">
          <FieldLabel htmlFor="retention">{t("st.retention")}</FieldLabel>
          <Select
            value={String(activeOrg.dataRetentionDays)}
            onValueChange={(v) => isAdmin && update.mutate({ dataRetentionDays: Number(v) })}
            disabled={!isAdmin}
          >
            <SelectTrigger id="retention" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RETENTION_OPTIONS.map((d) => (
                <SelectItem key={d} value={String(d)}>
                  {t("st.retentionDays", { days: d })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>{t("st.retentionHint")}</FieldDescription>
          {/* The PUT applies at once (no save button on this card) — say so. */}
          <FieldDescription>{t("settingsfix.localeInstant")}</FieldDescription>
        </Field>
        <p className="mt-6 flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
          {t("st.pdpl")}
        </p>
      </SectionCard>

      {/* Export */}
      <SectionCard title={t("st.exportTitle")} subtitle={t("st.exportDesc")}>
        {isAdmin ? (
          <Button disabled={exportAll.isPending} onClick={() => exportAll.mutate()}>
            {exportAll.isPending ? <Spinner aria-hidden /> : <Download aria-hidden />}
            {t("st.exportBtn")}
          </Button>
        ) : (
          // The export API is ADMIN-only (/api/data/export) — disable with an
          // explanatory tooltip. Disabled buttons drop pointer events, so the
          // trigger sits in a tabIndex={-1} span — not a keyboard stop (same
          // pattern as billing-view).
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={-1} className="inline-block rounded-md">
                <Button disabled>
                  <Download className="size-4" aria-hidden />
                  {t("st.exportBtn")}
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>{t("settingsfix.needsAdmin")}</TooltipContent>
          </Tooltip>
        )}
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <DatabaseBackup className="size-3.5" />
          wasil-export.json
        </p>
      </SectionCard>

      {/* Danger zone — kit Alert (destructive variant) instead of a hand-rolled
          tinted section; same surface, one callout family across the app. */}
      <Alert variant="destructive" className="lg:col-span-2">
        <Trash2 aria-hidden />
        <AlertTitle className="text-sm font-semibold">{t("st.dangerTitle")}</AlertTitle>
        <AlertDescription className="text-sm leading-relaxed">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-xl">{t("st.dangerDesc")}</p>
            {isOwner ? (
            <AlertDialog
            open={dangerOpen}
            onOpenChange={(o) => {
              setDangerOpen(o);
              // Reset on EVERY close (ESC/overlay included, not just Cancel):
              // reopening must never show the org name pre-typed with the
              // destructive button already armed.
              if (!o) {
                setConfirmName("");
                setConfirmPassword("");
              }
            }}
          >
            <AlertDialogTrigger asChild>
              <Button variant="destructive">
                <Trash2 className="size-4" aria-hidden />
                {t("st.dangerConfirm")}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("st.dangerTitle")}</AlertDialogTitle>
                <AlertDialogDescription>{t("st.dangerDesc")}</AlertDialogDescription>
              </AlertDialogHeader>
              <FieldGroup className="gap-3">
                <Field
                  data-invalid={confirmName.length > 0 && confirmName !== activeOrg.name}
                >
                  <FieldLabel htmlFor="danger-confirm">{t("st.dangerType")}</FieldLabel>
                  <Input
                    id="danger-confirm"
                    value={confirmName}
                    onChange={(e) => setConfirmName(e.target.value)}
                    placeholder={activeOrg.name}
                    autoComplete="off"
                    aria-invalid={
                      confirmName.length > 0 && confirmName !== activeOrg.name || undefined
                    }
                    aria-describedby={
                      confirmName.length > 0 ? "danger-confirm-match" : undefined
                    }
                  />
                  {/* Live match indicator — the disabled confirm button alone
                      gave no reason. */}
                  {confirmName.length > 0 ? (
                    <p
                      id="danger-confirm-match"
                      aria-live="polite"
                      className={cn(
                        "flex items-center gap-1.5 text-xs font-medium",
                        confirmName === activeOrg.name ? "text-success" : "text-destructive",
                      )}
                    >
                      {confirmName === activeOrg.name ? (
                        <Check className="size-3.5 shrink-0" aria-hidden />
                      ) : (
                        <X className="size-3.5 shrink-0" aria-hidden />
                      )}
                      {confirmName === activeOrg.name
                        ? t("datafix.matchYes")
                        : t("datafix.matchNo")}
                    </p>
                  ) : null}
                </Field>
                <Field>
                  <FieldLabel htmlFor="danger-password">{t("st.dangerPassword")}</FieldLabel>
                  <Input
                    id="danger-password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="current-password"
                  />
                </Field>
              </FieldGroup>
              <AlertDialogFooter>
                <AlertDialogCancel
                  onClick={() => {
                    setConfirmName("");
                    setConfirmPassword("");
                  }}
                >
                  {t("common.cancel")}
                </AlertDialogCancel>
                <AlertDialogAction
                  className={destructiveDialogAction}
                  disabled={
                    !isOwner ||
                    confirmName !== activeOrg.name ||
                    !confirmPassword ||
                    deleteAll.isPending
                  }
                  onClick={(e) => {
                    e.preventDefault();
                    deleteAll.mutate({ name: confirmName, password: confirmPassword });
                  }}
                >
                  {deleteAll.isPending ? <Spinner aria-hidden /> : null}
                  {t("st.dangerConfirm")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
            ) : (
              // Non-owner: tooltip-gated disabled trigger (billing pattern) —
              // no dead dialog that would always 403 on the API.
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={-1} className="inline-block rounded-md">
                    <Button variant="destructive" disabled>
                      <Trash2 className="size-4" aria-hidden />
                      {t("st.dangerConfirm")}
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>{t("st.dangerOwnerOnly")}</TooltipContent>
              </Tooltip>
            )}
          </div>
        </AlertDescription>
      </Alert>
    </div>
  );
}
