"use client";
/* ─────────────────────────── Security (T1) ─────────────────────────── */

import * as React from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, Copy, Lock, MailCheck, MonitorSmartphone, ShieldCheck, Trash2,
} from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@tanstack/react-table";
import { SectionCard, destructiveDialogAction, Spinner, ErrRetry } from "@/components/shared/ui-bits";
import { DataTable } from "@/components/shared/data-table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

// Local hook — both 2FA dialogs must reset their transient state on EVERY
// close path (Esc / overlay / Cancel) so reopening never shows a stale
// half-typed code or a leftover secret. Extracted from two identical inline
// onOpenChange blocks.
function useResetOnClose(setOpen: (open: boolean) => void, reset: () => void) {
  return (open: boolean) => {
    setOpen(open);
    if (!open) reset();
  };
}

export function SecurityTab() {
  const { t, lang } = useI18n();
  const user = useApp((s) => s.user);
  const qc = useQueryClient();

  // Password change form
  const [cur, setCur] = useState("");
  const [nw, setNw] = useState("");
  const [cf, setCf] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  // Which field the error belongs to — short → new, mismatch → confirm,
  // server errors (wrong current password) stay form-wide (ISSUE-073 pattern).
  const [pwField, setPwField] = useState<"cur" | "nw" | "cf" | null>(null);

  // 2FA state
  const [setupOpen, setSetupOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [twoFaError, setTwoFaError] = useState<string | null>(null);
  const [twoFaPw, setTwoFaPw] = useState(""); // FN-3: password re-auth for enable
  const [resendBusy, setResendBusy] = useState(false);

  const twoFaEnabled = !!user?.twoFactorEnabled;

  // Signed-in devices (ISSUE-046): list + revoke user sessions.
  const sessionsQ = useQuery({ queryKey: ["sessions"], queryFn: () => api.auth.sessionsList() });
  const revokeM = useMutation({
    mutationFn: (id: string) => api.auth.sessionRevoke(id),
    onSuccess: async () => {
      toast.success(t("common.success"), { description: t("authfix.sessRevoked") });
      await qc.invalidateQueries({ queryKey: ["sessions"] });
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });
  const sessions = sessionsQ.data?.sessions ?? [];

  // Signed-in devices — shared DataTable (ISSUE-101 B3b). The current device
  // keeps its "no revoke" guard: revoking it here would sign the user out
  // mid-session, so its action cell renders nothing.
  const sessionColumns = React.useMemo<ColumnDef<(typeof sessions)[number], unknown>[]>(
    () => [
      {
        accessorKey: "device",
        id: "device",
        meta: { label: t("authfix.sessDevice") },
        header: () => t("authfix.sessDevice"),
        cell: ({ row }) => (
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-medium" dir="auto">
              {row.original.device || t("authfix.sessUnknownDevice")}
            </span>
            {row.original.current ? <Badge variant="soft">{t("authfix.sessCurrent")}</Badge> : null}
          </span>
        ),
      },
      {
        accessorKey: "createdAt",
        meta: { label: t("authfix.sessAddedCol"), th: "hidden lg:table-cell", td: "hidden whitespace-nowrap text-xs tabular-nums text-muted-foreground lg:table-cell" },
        header: () => t("authfix.sessAddedCol"),
        cell: ({ getValue }) => fmtDateTime(String(getValue()), lang),
      },
      {
        accessorKey: "expiresAt",
        meta: { label: t("authfix.sessExpiresCol"), th: "hidden lg:table-cell", td: "hidden whitespace-nowrap text-xs tabular-nums text-muted-foreground lg:table-cell" },
        header: () => t("authfix.sessExpiresCol"),
        cell: ({ getValue }) => fmtDateTime(String(getValue()), lang),
      },
      {
        id: "__actions",
        meta: { th: "text-end" },
        header: () => null,
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) =>
          row.original.current ? null : (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 shrink-0 text-muted-foreground hover:text-destructive sm:size-9"
                  aria-label={t("authfix.sessRevoke")}
                  disabled={revokeM.isPending && revokeM.variables === row.original.id}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t("authfix.sessRevokeConfirmTitle")}</AlertDialogTitle>
                  <AlertDialogDescription>{t("authfix.sessRevokeConfirmBody")}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                  <AlertDialogAction
                    className={destructiveDialogAction}
                    disabled={revokeM.isPending}
                    onClick={() => revokeM.mutate(row.original.id)}
                  >
                    {revokeM.isPending ? <Spinner /> : null}
                    {t("authfix.sessRevoke")}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ),
      },
    ],
    [t, lang, revokeM, revokeM.isPending, revokeM.variables],
  );

  // Per-dialog close+reset handlers (see useResetOnClose above).
  const closeSetup = useResetOnClose(setSetupOpen, () => {
    setSetup(null);
    setCode("");
    setTwoFaPw("");
    setTwoFaError(null);
  });
  const closeDisable = useResetOnClose(setDisableOpen, () => {
    setCode("");
    setTwoFaError(null);
  });

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwField(null);
    if (nw.length < 8) {
      setPwError(t("authfix.pwShort"));
      setPwField("nw");
      return;
    }
    if (nw !== cf) {
      setPwError(t("authfix.pwMismatch"));
      setPwField("cf");
      return;
    }
    setPwBusy(true);
    try {
      await api.auth.changePassword(cur, nw);
      setCur("");
      setNw("");
      setCf("");
      toast.success(t("common.success"), { description: t("authfix.pwUpdated") });
      await qc.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setPwError(errorMessage(err));
    } finally {
      setPwBusy(false);
    }
  };

  const startSetup = async () => {
    setTwoFaError(null);
    setTwoFaBusy(true);
    try {
      const r = await api.auth.twoFa({ action: "setup" });
      setSetup({ secret: r.secret ?? "", uri: r.uri ?? "" });
      setCode("");
      setSetupOpen(true);
    } catch (err) {
      setTwoFaError(errorMessage(err));
    } finally {
      setTwoFaBusy(false);
    }
  };

  const confirmEnable = async () => {
    if (!setup) return;
    setTwoFaError(null);
    if (!twoFaPw) {
      setTwoFaError(t("authfix.pwRequired"));
      return;
    }
    setTwoFaBusy(true);
    try {
      // Audit r2 (FN-3): enable re-auths with the password — a hijacked
      // session cannot bolt an attacker TOTP secret onto the account.
      await api.auth.twoFa({ action: "enable", secret: setup.secret, code: code.trim(), currentPassword: twoFaPw });
      setSetupOpen(false);
      setSetup(null);
      setCode("");
      setTwoFaPw("");
      toast.success(t("common.success"), { description: t("authfix.twoFaEnabled") });
      await qc.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setTwoFaError(errorMessage(err));
    } finally {
      setTwoFaBusy(false);
    }
  };

  const confirmDisable = async () => {
    setTwoFaError(null);
    setTwoFaBusy(true);
    try {
      await api.auth.twoFa({ action: "disable", code: code.trim() });
      setDisableOpen(false);
      setCode("");
      toast.success(t("common.success"), { description: t("authfix.twoFaDisabled") });
      await qc.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setTwoFaError(errorMessage(err));
    } finally {
      setTwoFaBusy(false);
    }
  };

  const resendVerification = async () => {
    setResendBusy(true);
    try {
      await api.auth.resendVerification();
      toast.success(t("common.success"), { description: t("authfix.verifyResent") });
    } catch (err) {
      toast.error(t("common.error"), { description: errorMessage(err) });
    } finally {
      setResendBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {user && !user.emailVerified && (
        <SectionCard title={t("authfix.verifyTitle")} className="lg:col-span-2">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              <p className="text-sm text-muted-foreground">{t("authfix.verifyDesc")}</p>
            </div>
            <Button variant="outline" size="sm" disabled={resendBusy} onClick={resendVerification} className="shrink-0">
              {resendBusy ? <Spinner className="size-3.5" /> : <MailCheck className="size-3.5" />}
              {t("authfix.verifyResend")}
            </Button>
          </div>
        </SectionCard>
      )}

      <SectionCard title={t("authfix.pwTitle")}>
        {/* noValidate — the inputs carry required/minLength, but native bubbles
            are English-only on an Arabic-first UI; the inline FieldErrors below
            are the single error surface. */}
        <form onSubmit={submitPassword} noValidate className="flex flex-col gap-4">
          {/* Field grammar (ISSUE-073/D24): data-invalid on the Field pairs with
              aria-invalid on the control; FieldError owns role="alert" and the
              describedby id. Short → new field, mismatch → confirm field,
              server errors stay form-wide (Alert below). */}
          <FieldGroup className="gap-4">
            <Field data-invalid={pwField === "cur"}>
              <FieldLabel htmlFor="sec-pw-cur">{t("authfix.pwCurrent")}</FieldLabel>
              <Input id="sec-pw-cur" type="password" dir="ltr" autoComplete="current-password" required value={cur} onChange={(e) => setCur(e.target.value)} className="text-start" />
            </Field>
            <Field data-invalid={pwField === "nw"}>
              <FieldLabel htmlFor="sec-pw-new">{t("authfix.pwNew")}</FieldLabel>
              <Input
                id="sec-pw-new"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                required
                minLength={8}
                value={nw}
                onChange={(e) => setNw(e.target.value)}
                className="text-start"
                aria-invalid={pwField === "nw" || undefined}
                aria-describedby={pwError && pwField === "nw" ? "sec-pw-new-error" : undefined}
              />
              {pwError && pwField === "nw" ? <FieldError id="sec-pw-new-error">{pwError}</FieldError> : null}
            </Field>
            <Field data-invalid={pwField === "cf"}>
              <FieldLabel htmlFor="sec-pw-cf">{t("authfix.pwConfirm")}</FieldLabel>
              <Input
                id="sec-pw-cf"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                required
                minLength={8}
                value={cf}
                onChange={(e) => setCf(e.target.value)}
                className="text-start"
                aria-invalid={pwField === "cf" || undefined}
                aria-describedby={pwError && pwField === "cf" ? "sec-pw-cf-error" : undefined}
              />
              {pwError && pwField === "cf" ? <FieldError id="sec-pw-cf-error">{pwError}</FieldError> : null}
            </Field>
          </FieldGroup>
          {pwError && pwField === null && (
            <Alert variant="destructive">
              <AlertTriangle aria-hidden />
              <AlertDescription>{pwError}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" disabled={pwBusy} className="w-full sm:w-auto">
            {pwBusy && <Spinner />}
            {t("authfix.pwUpdate")}
          </Button>
        </form>
      </SectionCard>

      <SectionCard title={t("authfix.twoFaTitle")}>
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {twoFaEnabled ? <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden /> : <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
              <Badge variant={twoFaEnabled ? "default" : "secondary"}>{twoFaEnabled ? t("authfix.twoFaOn") : t("authfix.twoFaOff")}</Badge>
            </div>
            {twoFaEnabled ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setCode("");
                  setTwoFaError(null);
                  setDisableOpen(true);
                }}
              >
                {t("authfix.twoFaDisable")}
              </Button>
            ) : (
              <Button size="sm" disabled={twoFaBusy} onClick={startSetup}>
                {twoFaBusy && <Spinner className="size-3.5" />}
                {t("authfix.twoFaEnable")}
              </Button>
            )}
          </div>
          <p className="text-sm text-muted-foreground">{t("authfix.twoFaDesc")}</p>
        </div>
      </SectionCard>

      {/* Signed-in devices (ISSUE-046): list + revoke sessions via the shared
          DataTable (ISSUE-101 B3b). The current device's row carries no revoke
          affordance — revoking it here would sign the user out mid-session;
          logout lives in the shell menu. */}
      <SectionCard title={t("authfix.sessTitle")} subtitle={t("authfix.sessDesc")} className="lg:col-span-2">
        {sessionsQ.isError ? (
          // DS-03 rule: query-level failure renders the shared ErrRetry.
          <ErrRetry onRetry={() => sessionsQ.refetch()} errorMessage={errorMessage(sessionsQ.error)} />
        ) : (
          <DataTable
            columns={sessionColumns}
            data={sessions}
            loading={sessionsQ.isLoading}
            emptyTitle={t("authfix.sessEmpty")}
            emptyIcon={MonitorSmartphone}
            pageSize={0}
            bodyClassName={cn(sessions.length > 6 && "max-h-96 overflow-y-auto")}
            caption={t("authfix.sessTitle")}
          />
        )}
      </SectionCard>

      {/* 2FA enable dialog */}
      <Dialog open={setupOpen} onOpenChange={closeSetup}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("authfix.twoFaSetupTitle")}</DialogTitle>
            <DialogDescription>{t("authfix.twoFaSetupDesc")}</DialogDescription>
          </DialogHeader>
          {setup && (
            <FieldGroup className="gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="twofa-secret">{t("authfix.twoFaSecret")}</Label>
                <div className="flex items-center gap-2" dir="ltr">
                  <code id="twofa-secret" className="flex-1 select-all rounded-md bg-muted px-3 py-2 font-mono text-xs break-all">
                    {setup.secret}
                  </code>
                  <Button type="button" variant="outline" size="icon" className="size-11 shrink-0 sm:size-9" aria-label={t("common.copy")} onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(setup.secret);
                      toast.success(t("common.success"), { description: t("common.copied") });
                    } catch {
                      toast.error(t("common.error"), { description: t("agents.clipboardFail") });
                    }
                  }}>
                    <Copy className="size-4" aria-hidden />
                  </Button>
                </div>
              </div>
              <Field>
                <FieldLabel htmlFor="twofa-code">{t("authfix.twoFaCode")}</FieldLabel>
                {/* 6-slot OTP input — replaces the free-text input (digits only,
                    one char per cell, paste-friendly). dir=ltr: codes always read LTR. */}
                <div dir="ltr">
                  <InputOTP
                    id="twofa-code"
                    maxLength={6}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    aria-label={t("authfix.twoFaCode")}
                    value={code}
                    onChange={(v) => setCode(v.replace(/\D/g, ""))}
                  >
                    <InputOTPGroup>
                      {Array.from({ length: 6 }).map((_, i) => (
                        <InputOTPSlot key={i} index={i} />
                      ))}
                    </InputOTPGroup>
                  </InputOTP>
                </div>
              </Field>
              {/* FN-3: password re-auth — same proof as password change. */}
              <Field>
                <FieldLabel htmlFor="twofa-pw">{t("authfix.pwCurrent")}</FieldLabel>
                <Input
                  id="twofa-pw"
                  type="password"
                  dir="ltr"
                  autoComplete="current-password"
                  required
                  value={twoFaPw}
                  onChange={(e) => setTwoFaPw(e.target.value)}
                  className="text-start"
                />
              </Field>
              {twoFaError && (
                <Alert variant="destructive">
                  <AlertTriangle aria-hidden />
                  <AlertDescription>{twoFaError}</AlertDescription>
                </Alert>
              )}
            </FieldGroup>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => closeSetup(false)}>
              {t("common.cancel")}
            </Button>
            <Button onClick={confirmEnable} disabled={twoFaBusy || code.trim().length !== 6 || !twoFaPw}>
              {twoFaBusy && <Spinner />}
              {t("authfix.twoFaConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 2FA disable dialog */}
      <Dialog open={disableOpen} onOpenChange={closeDisable}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("authfix.twoFaDisableTitle")}</DialogTitle>
            <DialogDescription>{t("authfix.twoFaDisableDesc")}</DialogDescription>
          </DialogHeader>
          <FieldGroup className="gap-3">
            <Field>
              <FieldLabel htmlFor="twofa-disable-code">{t("authfix.twoFaCode")}</FieldLabel>
              <div dir="ltr">
                <InputOTP
                  id="twofa-disable-code"
                  maxLength={6}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  aria-label={t("authfix.twoFaCode")}
                  value={code}
                  onChange={(v) => setCode(v.replace(/\D/g, ""))}
                >
                  <InputOTPGroup>
                    {Array.from({ length: 6 }).map((_, i) => (
                      <InputOTPSlot key={i} index={i} />
                    ))}
                  </InputOTPGroup>
                </InputOTP>
              </div>
            </Field>
            {twoFaError && (
              <Alert variant="destructive">
                <AlertTriangle aria-hidden />
                <AlertDescription>{twoFaError}</AlertDescription>
              </Alert>
            )}
          </FieldGroup>
          <DialogFooter>
            <Button variant="outline" onClick={() => closeDisable(false)}>
              {t("common.cancel")}
            </Button>
            <Button variant="destructive" className={destructiveDialogAction} onClick={confirmDisable} disabled={twoFaBusy || code.trim().length !== 6}>
              {twoFaBusy && <Spinner />}
              {t("authfix.twoFaDisableConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
