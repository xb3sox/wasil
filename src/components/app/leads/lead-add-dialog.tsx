"use client";
// Manual add lead dialog — fully self-contained (own draft state + create
// mutation, resets the draft on every close path).

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import { Spinner } from "@/components/shared/ui-bits";
import { EMAIL_RE, PHONE_RE } from "./leads-shared";

// ── manual add dialog ─────────────────────────────────────────────────────────

export function AddLeadDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();

  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [interest, setInterest] = React.useState("");
  // Inline field errors (name/email/phone) — validated on submit, cleared on change.
  const [errors, setErrors] = React.useState<{ name?: string; phone?: string; email?: string }>({});
  const nameRef = React.useRef<HTMLInputElement>(null);

  // Focus the primary field on open — the dialog is keyboard-first.
  React.useEffect(() => {
    if (open) nameRef.current?.focus();
  }, [open]);

  const createMut = useMutation({
    mutationFn: () =>
      api.leads.create({
        name: name.trim(),
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        interest: interest.trim() || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast.success(t("biz.leads.toastCreated"));
      setName("");
      setPhone("");
      setEmail("");
      setInterest("");
      setErrors({});
      onOpenChange(false);
    },
    onError: (err) =>
      toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  const closeWithReset = (o: boolean) => {
    // Cancelling discards the draft — reopening must not resurrect it.
    if (!o) {
      setName("");
      setPhone("");
      setEmail("");
      setInterest("");
      setErrors({});
    }
    onOpenChange(o);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={closeWithReset}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("biz.leads.addTitle")}</DialogTitle>
          <DialogDescription>{t("biz.leads.addDesc")}</DialogDescription>
        </DialogHeader>
        {/* Form so Enter submits; noValidate — the type="email" native bubble
            would fire before the inline errors below ever render. */}
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (createMut.isPending) return;
            // Name is the one hard requirement — an empty submit attempt shows
            // the inline error instead of dying on a disabled button.
            const next: typeof errors = {};
            if (!name.trim()) next.name = t("datafix.nameRequired");
            // Optional fields validate only when filled.
            const emailV = email.trim();
            if (emailV && !EMAIL_RE.test(emailV)) next.email = t("datafix.emailInvalid");
            const phoneV = phone.trim();
            if (phoneV && !PHONE_RE.test(phoneV)) next.phone = t("datafix.phoneInvalid");
            setErrors(next);
            if (next.name || next.email || next.phone) return;
            createMut.mutate();
          }}
        >
          {/* shadcn Field grammar (ISSUE-072): FieldGroup/Field own the
              label-control-error stack; data-invalid on the Field pairs with
              aria-invalid on the control; FieldError keeps role="alert" and
              the aria-describedby id contract exactly as before. */}
          <FieldGroup className="gap-3">
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="add-lead-name">{t("common.name")}</FieldLabel>
              <Input
                ref={nameRef}
                id="add-lead-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errors.name) setErrors((p) => ({ ...p, name: undefined }));
                }}
                autoComplete="name"
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? "add-lead-name-error" : undefined}
              />
              {errors.name ? (
                <FieldError id="add-lead-name-error">{errors.name}</FieldError>
              ) : null}
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field data-invalid={!!errors.phone}>
                <FieldLabel htmlFor="add-lead-phone">{t("common.phone")}</FieldLabel>
                <Input
                  id="add-lead-phone"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (errors.phone) setErrors((p) => ({ ...p, phone: undefined }));
                  }}
                  dir="ltr"
                  inputMode="tel"
                  autoComplete="tel"
                  aria-invalid={!!errors.phone}
                  aria-describedby={errors.phone ? "add-lead-phone-error" : undefined}
                />
                {errors.phone ? (
                  <FieldError id="add-lead-phone-error">{errors.phone}</FieldError>
                ) : null}
              </Field>
              <Field data-invalid={!!errors.email}>
                <FieldLabel htmlFor="add-lead-email">{t("common.email")}</FieldLabel>
                <Input
                  id="add-lead-email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errors.email) setErrors((p) => ({ ...p, email: undefined }));
                  }}
                  dir="ltr"
                  inputMode="email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={!!errors.email}
                  aria-describedby={errors.email ? "add-lead-email-error" : undefined}
                />
                {errors.email ? (
                  <FieldError id="add-lead-email-error">{errors.email}</FieldError>
                ) : null}
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="add-lead-interest">{t("biz.leads.interest")}</FieldLabel>
              <Input id="add-lead-interest" value={interest} onChange={(e) => setInterest(e.target.value)} />
            </Field>
          </FieldGroup>
          <DialogFooter>
            {/* Same reset path as overlay/Esc cancel — a raw onOpenChange(false)
                here would resurrect the typed draft on reopen. */}
            <Button type="button" variant="outline" onClick={() => closeWithReset(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={createMut.isPending}>
              {createMut.isPending ? <Spinner className="size-4" /> : <UserPlus aria-hidden />}
              {t("common.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
