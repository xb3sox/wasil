"use client";
// Auth form fields — signup name/org, email, password (+ inline forgot link)
// and the 2FA challenge field. Stateless presentational block: every field
// reads props and reports changes upward, so element ids (auth-email-error /
// auth-password-error / auth-2fa) and the aria-describedby pairing stay
// byte-identical to the pre-split form.

import { useI18n } from "@/lib/i18n";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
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
              {/* min-h-11: same 44px height as the email/password groups below —
                  one form, one input height (QA S4; the kit default h-8 made the
                  signup fields 12px shorter than the login fields beside them). */}
              <Input id="auth-name" autoComplete="name" className="min-h-11" value={form.name} onChange={(e) => onFormChange({ ...form, name: e.target.value })} placeholder={t("auth.namePh")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="auth-org">{t("auth.orgName")}</FieldLabel>
              <Input id="auth-org" autoComplete="organization" className="min-h-11" value={form.orgName} onChange={(e) => onFormChange({ ...form, orgName: e.target.value })} placeholder={t("auth.orgNamePh")} />
            </Field>
          </>
        )}

        {mode !== "reset" && (
          <Field data-invalid={errorField === "email"}>
            <FieldLabel htmlFor="auth-email">{t("auth.email")}</FieldLabel>
            {/* Kit InputGroup (ISSUE-101 B1): the Mail icon rides the leading
                addon instead of a hand-placed absolute span. dir="ltr" on the
                group: the email content is LTR, so the addon and its inline-start
                padding resolve in LTR terms even under the RTL page.
                min-h-11 (QA S4): the kit group defaults to h-8 (32px) while the
                password group sat at 44px — one form, one input height, and a
                44px touch target on the primary field. h-full on the control
                stretches the input across the taller group. */}
            <InputGroup dir="ltr" className="min-h-11">
              <InputGroupAddon align="inline-start">
                <Mail aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                id="auth-email"
                type="email"
                required
                dir="ltr"
                autoComplete="email"
                spellCheck={false}
                autoCapitalize="none"
                className="h-full text-start"
                value={form.email}
                onChange={(e) => onFormChange({ ...form, email: e.target.value })}
                placeholder="name@company.sa"
                aria-invalid={errorField === "email" ? true : undefined}
                aria-describedby={error && errorField === "email" ? "auth-email-error" : undefined}
              />
            </InputGroup>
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
                // QA S4 — 44px hit area without visual inflation: py-2 pads
                // the target to min-h-11 while -mx-2/px-2 cancel out so the
                // text stays exactly where it was.
                <button
                  type="button"
                  onClick={onForgotClick}
                  className="-mx-2 inline-flex min-h-11 items-center rounded-sm px-2 py-2 text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {t("auth.forgotInline")}
                </button>
              )}
            </div>
            {/* Kit InputGroup (ISSUE-101 B1): Lock addon + trailing eye toggle.
                dir="ltr" on the group: the input inside is LTR, so the addon and
                the eye button resolve against the same direction — under page
                RTL they used to disagree (padding reserved on the right, button
                rendered at the left, overlapping the typed password).
                min-h-11 (QA S4): the 44px height is now unconditional (the old
                sm:h-9 shrink re-introduced a 32/44 mismatch on desktop); the
                eye toggle keeps size-11 for a 44px touch target on mobile and
                a compact size-8 on pointer screens. */}
            <InputGroup dir="ltr" className="min-h-11">
              <InputGroupAddon align="inline-start">
                <Lock aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                id="auth-password"
                type={showPw ? "text" : "password"}
                required
                dir="ltr"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                minLength={mode === "signin" ? undefined : 8}
                className="h-full text-start"
                value={form.password}
                onChange={(e) => onFormChange({ ...form, password: e.target.value })}
                aria-invalid={errorField === "password" ? true : undefined}
                aria-describedby={error && errorField === "password" ? "auth-password-error" : undefined}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  className="size-11 sm:size-8"
                  onClick={onToggleShowPw}
                  aria-label={t("auth.togglePassword")}
                  aria-pressed={showPw}
                >
                  {showPw ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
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
