"use client";
// Auth form fields — signup name/org, email, password (+ inline forgot link)
// and the 2FA challenge field. Stateless presentational block: every field
// reads props and reports changes upward, so element ids (auth-email-error /
// auth-password-error / auth-2fa) and the aria-describedby pairing stay
// byte-identical to the pre-split form.

import { useI18n } from "@/lib/i18n";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Mail, Lock, Eye, EyeOff } from "lucide-react";

export type AuthMode = "signin" | "signup" | "forgot" | "reset";

export type AuthFormState = { email: string; password: string; name: string; orgName: string; code: string };

export function AuthFields({
  mode,
  form,
  onFormChange,
  error,
  errorField,
  showPw,
  onToggleShowPw,
  twoFaNeeded,
  onForgotClick,
}: {
  mode: AuthMode;
  form: AuthFormState;
  onFormChange: (next: AuthFormState) => void;
  error: string | null;
  errorField: "email" | "password" | null;
  showPw: boolean;
  onToggleShowPw: () => void;
  twoFaNeeded: boolean;
  onForgotClick: () => void;
}) {
  const { t } = useI18n();
  return (
    <>
        {mode === "signup" && (
          <>
            <Field>
              <FieldLabel htmlFor="auth-name">{t("auth.name")}</FieldLabel>
              <Input id="auth-name" autoComplete="name" value={form.name} onChange={(e) => onFormChange({ ...form, name: e.target.value })} placeholder={t("auth.namePh")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="auth-org">{t("auth.orgName")}</FieldLabel>
              <Input id="auth-org" autoComplete="organization" value={form.orgName} onChange={(e) => onFormChange({ ...form, orgName: e.target.value })} placeholder={t("auth.orgNamePh")} />
            </Field>
          </>
        )}

        {mode !== "reset" && (
          <Field data-invalid={errorField === "email"}>
            <FieldLabel htmlFor="auth-email">{t("auth.email")}</FieldLabel>
            {/* dir="ltr" wrapper: the email content is LTR, so the leading
                Mail icon and its inline-start padding resolve in LTR terms. */}
            <div className="relative" dir="ltr">
              <Mail className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                id="auth-email"
                type="email"
                required
                dir="ltr"
                autoComplete="email"
                spellCheck={false}
                autoCapitalize="none"
                className="ps-10 text-start"
                value={form.email}
                onChange={(e) => onFormChange({ ...form, email: e.target.value })}
                placeholder="name@company.sa"
                aria-invalid={errorField === "email" ? true : undefined}
                aria-describedby={error && errorField === "email" ? "auth-email-error" : undefined}
              />
            </div>
            {error && errorField === "email" ? (
              <FieldError id="auth-email-error">{error}</FieldError>
            ) : null}
          </Field>
        )}

        {(mode === "signin" || mode === "signup" || mode === "reset") && (
          <Field data-invalid={errorField === "password"}>
            {/* Forgot-password sits inline beside its field's label — users
                reach it where the problem occurs, not after the CTA. */}
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="auth-password">{mode === "reset" ? t("authfix.resetNew") : t("auth.password")}</FieldLabel>
              {mode === "signin" && !twoFaNeeded && (
                <button
                  type="button"
                  onClick={onForgotClick}
                  className="text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {t("auth.forgotInline")}
                </button>
              )}
            </div>
            {/* dir="ltr" on the wrapper: the input inside is LTR, so the eye
                button's `end-*` and the input's `pe-*` must resolve against the
                same direction — under page RTL they used to disagree (padding
                reserved on the right, button rendered at the left, overlapping
                the typed password). */}
            <div className="relative" dir="ltr">
              <Lock className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                id="auth-password"
                type={showPw ? "text" : "password"}
                required
                dir="ltr"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                minLength={mode === "signin" ? undefined : 8}
                className="text-start ps-10 pe-10"
                value={form.password}
                onChange={(e) => onFormChange({ ...form, password: e.target.value })}
                placeholder="••••••••"
                aria-invalid={errorField === "password" ? true : undefined}
                aria-describedby={error && errorField === "password" ? "auth-password-error" : undefined}
              />
              <button
                type="button"
                onClick={onToggleShowPw}
                className="absolute end-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                aria-label={t("auth.togglePassword")}
                aria-pressed={showPw}
              >
                {showPw ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
            </div>
            {/* State the rule BEFORE the error — signup/reset enforce min 8 at
                submit; the hint prevents the round-trip. */}
            {mode !== "signin" && (
              <FieldDescription>{t("authfix.passwordRule")}</FieldDescription>
            )}
            {error && errorField === "password" ? (
              <FieldError id="auth-password-error">{error}</FieldError>
            ) : null}
          </Field>
        )}

        {twoFaNeeded && mode === "signin" && (
          <Field className="rounded-xl border border-primary/30 bg-primary/10 p-3">
            <FieldLabel htmlFor="auth-2fa">{t("authfix.twoFaLoginTitle")}</FieldLabel>
            {/* Six-slot OTP input (kit) replaces the single tracking-widest
                field: auto-advance, paste handling and per-slot focus — the
                premium 2FA pattern. dir=ltr island kept for the digit run. */}
            <div dir="ltr">
              <InputOTP
                id="auth-2fa"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                value={form.code}
                onChange={(v) => onFormChange({ ...form, code: v.replace(/\D/g, "") })}
                containerClassName="justify-start"
              >
                <InputOTPGroup>
                  {Array.from({ length: 6 }).map((_, i) => (
                    <InputOTPSlot key={i} index={i} />
                  ))}
                </InputOTPGroup>
              </InputOTP>
            </div>
          </Field>
        )}
    </>
  );
}
