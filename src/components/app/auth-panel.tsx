"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldError, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Spinner, IconChip } from "@/components/shared/ui-bits";
import { BrandMark } from "@/components/shared/brand-mark";
import { Sparkles, Eye, EyeOff, MailCheck, Mail, Lock, KeyRound, Check, Copy, Crown, ShieldCheck, UserCog, Headset, ServerCog, CircleAlert, CircleCheck, Users } from "lucide-react";
import { api, errorMessage, setActiveOrgClientId, ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useApp, viewToQuery, type View } from "@/lib/store";
import type { AuthUser, MeResponse } from "@/lib/types";

/**
 * Which field a sign-in/up failure belongs to. Wrong-credential errors
 * (UNAUTHORIZED — the server deliberately returns one generic message for an
 * unknown email AND a wrong password, so it can never mark the email) point at
 * the password field; email-shape failures (zod VALIDATION) and sign-up email
 * collisions (CONFLICT) point at the email field. The 2FA challenge is not an
 * error state — it opens the code field instead. Everything else (rate
 * limit, network, internal) is form-wide and marks neither input.
 */
function authErrorField(e: unknown): "email" | "password" | null {
  if (!(e instanceof ApiError)) return null;
  if (e.code === "TWO_FA_REQUIRED") return null;
  if (e.code === "UNAUTHORIZED") return "password";
  if (e.code === "CONFLICT" || e.code === "VALIDATION") return "email";
  return null;
}

type AuthMode = "signin" | "signup" | "forgot" | "reset";

/**
 * One-click demo personas (DEMO_MODE only). Each maps to a seeded account so
 * reviewers can experience every permission tier — including the platform
 * operations console — without touching the keyboard.
 */
const DEMO_ACCOUNTS: { role: string; labelKey: string; email: string; landing: View }[] = [
  { role: "OWNER", labelKey: "st.roleOwner", email: "demo@wasil.ai", landing: "overview" },
  { role: "PLATFORM", labelKey: "auth.demoPlatform", email: "platform@wasil.ai", landing: "platform" },
  { role: "ADMIN", labelKey: "st.roleAdmin", email: "workspace-admin@wasil.ai", landing: "overview" }, // F-11: renamed from admin@wasil.ai
  { role: "AGENT_MANAGER", labelKey: "st.roleAgentManager", email: "manager@wasil.ai", landing: "overview" },
  { role: "SUPPORT_AGENT", labelKey: "st.roleSupportAgent", email: "noura@wasil.ai", landing: "inbox" },
  { role: "VIEWER", labelKey: "st.roleViewer", email: "viewer@wasil.ai", landing: "overview" },
];

/** Distinct glyph per persona — instant scannability across the grid. */
const DEMO_ROLE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  OWNER: Crown,
  PLATFORM: ServerCog,
  ADMIN: ShieldCheck,
  AGENT_MANAGER: UserCog,
  SUPPORT_AGENT: Headset,
  VIEWER: Eye,
};

/**
 * Inline feedback block for the auth form — one visual language for every
 * outcome: destructive alert (errors), positive confirmation (success), and a
 * brand-tinted notice (contextual info like invites / the 2FA challenge).
 * Icon + role make each state scannable and announced by screen readers.
 */
function Feedback({
  tone,
  icon: Icon,
  id,
  className = "",
  children,
}: {
  tone: "error" | "success" | "info";
  icon: React.ComponentType<{ className?: string }>;
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  // Delegates to the kit Alert (ISSUE-057): one callout system, the variants
  // carry the canonical tint recipe. The kit hardcodes role="alert", but a
  // spread `role: undefined` would clobber it — always pass one explicitly
  // (alert for errors, polite status for success/info).
  return (
    <Alert
      id={id}
      variant={tone === "error" ? "destructive" : tone}
      role={tone === "error" ? "alert" : "status"}
      className={className}
    >
      <Icon aria-hidden />
      <AlertDescription className="text-start leading-relaxed">{children}</AlertDescription>
    </Alert>
  );
}

function urlParam(key: string): string | null {
  try {
    return new URLSearchParams(window.location.search).get(key);
  } catch {
    return null;
  }
}

/** Drops consumed deep-link params (?verified / ?reset) from the address bar. */
function cleanUrlParams(keys: string[]) {
  try {
    const sp = new URLSearchParams(window.location.search);
    let touched = false;
    for (const k of keys) {
      if (sp.has(k)) {
        sp.delete(k);
        touched = true;
      }
    }
    if (touched) {
      const qs = sp.toString();
      window.history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : ""));
    }
  } catch {
    /* cosmetic only */
  }
}

export type AuthDeepLink = {
  invite: string | null;
  reset: string | null;
  verified: string | null;
  mode: string | null;
};

export function AuthPanel({ deepLink }: { deepLink: AuthDeepLink }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const router = useRouter();
  const setUser = useApp((s) => s.setUser);
  const setActiveOrg = useApp((s) => s.setActiveOrg);
  // Deep links: ?invite=TOKEN (team invite) and ?reset=TOKEN (password reset
  // link from the email) and ?verified=1|0 (email-verification outcome).
  // ?mode=signup preselects sign-up for the landing "Start free" funnel.
  // Passed from the server page (login/page.tsx reads searchParams) — QA-02:
  // these were useState(() => urlParam(...)) initializers, so SSR rendered
  // sign-in while the client hydrated reset/signup (hydration mismatch on
  // every "Start free" click and every email link).
  const { invite: inviteToken, reset: resetToken, verified, mode: modeParam } = deepLink;
  const [mode, setMode] = React.useState<AuthMode>(
    resetToken ? "reset" : inviteToken ? "signup" : modeParam === "signup" ? "signup" : "signin",
  );
  const [form, setForm] = React.useState({ email: "", password: "", name: "", orgName: "", code: "" });
  const [error, setError] = React.useState<string | null>(null);
  // Info carries a tone so the right icon renders: "success" for completed
  // flows (reset link sent, password updated), "info" for context-only notes
  // (the 2FA challenge is a next step, not an outcome).
  const [info, setInfo] = React.useState<{ text: string; tone: "success" | "info" } | null>(null);
  // Which input the current error belongs to — drives per-field aria-invalid
  const [errorField, setErrorField] = React.useState<"email" | "password" | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [showPw, setShowPw] = React.useState(false);
  // Persona currently signing in — powers the per-button spinner.
  const [demoRole, setDemoRole] = React.useState<string | null>(null);
  // Demo-password copy feedback (auto-resets).
  const [copiedPw, setCopiedPw] = React.useState(false);
  // 2FA challenge state — set when the server answers TWO_FA_REQUIRED.
  const [twoFaNeeded, setTwoFaNeeded] = React.useState(false);
  // Demo affordances only render when the server runs with DEMO_MODE.
  const [demoMode, setDemoMode] = React.useState(false);
  React.useEffect(() => {
    api
      .config()
      .then((c) => setDemoMode(c.demoMode))
      .catch(() => {});
  }, []);
  React.useEffect(() => {
    // verified / mode are one-shot context — strip them from the address bar
    // once consumed so a refresh doesn't replay the banner. reset / invite
    // tokens STAY in the URL until their flow completes: the panel state
    // would otherwise survive a refresh only until the first reload wiped
    // the token and forced the user back to the email link (a real support
    // complaint class). They are cleaned by the flows that consume them.
    cleanUrlParams(["verified", "mode"]);
  }, []);
  // Focus the mode's first field so keyboard entry starts immediately when
  // the dialog opens or the user switches modes (the 0ms timeout lets the
  // conditionally-rendered input mount first). The 2FA field autoFocuses on
  // its own mount when the challenge appears mid-sign-in.
  React.useEffect(() => {
    const firstId =
      mode === "signup" ? "auth-name" : mode === "reset" ? "auth-password" : "auth-email";
    const id = window.setTimeout(() => {
      document.getElementById(firstId)?.focus({ preventScroll: true });
    }, 0);
    return () => window.clearTimeout(id);
  }, [mode]);

  const applyMe = async (me: MeResponse, preferredView?: View): Promise<View | null> => {
    // Cancel any stale in-flight ["me"] fetch first — if it resolved after this
    // setQueryData it would overwrite the fresh session and bounce the user out.
    await qc.cancelQueries({ queryKey: ["me"] });
    qc.setQueryData(["me"], me);
    setUser(me.user);
    const m = me.memberships?.find((x) => x.org.id === me.activeOrgId) ?? me.memberships?.[0];
    setActiveOrgClientId(me.activeOrgId ?? null);
    setActiveOrg(m?.org ?? null, m?.role ?? null);
    // Role-aware landing: frontline operators start in the Inbox where they
    // work; owners/managers keep the Overview dashboard; the platform persona
    // opens the operations console directly. An explicit ?view= deep link
    // always wins. replaceState (not push) — this is the session's first
    // entry, not a navigation the back button should replay.
    const landing = preferredView ?? (m?.role === "SUPPORT_AGENT" ? ("inbox" as View) : null);
    if (landing && !urlParam("view")) {
      try {
        window.history.replaceState({ wasilView: true }, "", viewToQuery(landing));
      } catch {
        /* opaque origin — the in-store navigation still applies */
      }
      useApp.getState().applyNavigation(landing);
    }
    return landing;
  };

  /**
   * Runs an auth call end-to-end. Resolves with the post-login redirect
   * target ("/?view=…" or "/") once the session is applied, or null when
   * the flow must stay on the form (error, or the 2FA challenge opened).
   * The caller navigates — AuthPanel is mounted on /login, so the app mounts
   * through a real route change and boots with the token already stored.
   */
  const finish = async (fn: () => Promise<AuthUser>, preferredView?: View): Promise<string | null> => {
    setBusy(true);
    setError(null);
    setErrorField(null);
    try {
      await fn();
      setTwoFaNeeded(false);
      const landing = await applyMe(await api.auth.me(), preferredView);
      return landing ? viewToQuery(landing) : "/";
    } catch (e) {
      if (e instanceof ApiError && e.code === "TWO_FA_REQUIRED") {
        // Correct password — now ask for the authenticator code.
        setTwoFaNeeded(true);
        setInfo({ text: e.message, tone: "info" });
        setError(null);
        setErrorField(null);
      } else {
        setError(errorMessage(e, t("common.error")));
        // A wrong 2FA code must not mark the password field (it is correct —
        // the challenge is on the code): while the challenge is open,
        // credentials stay unmarked and the code input takes focus instead.
        setErrorField(twoFaNeeded ? null : authErrorField(e));
        if (twoFaNeeded) {
          setForm((f) => ({ ...f, code: "" }));
          window.setTimeout(() => document.getElementById("auth-2fa")?.focus({ preventScroll: true }), 0);
        }
      }
      return null;
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorField(null);
    setInfo(null);
    if (mode === "signin") {
      finish(() => api.auth.login(form.email.trim(), form.password, twoFaNeeded ? form.code.trim() : undefined)).then(
        (target) => {
          if (target) router.replace(target);
        },
      );
    } else if (mode === "forgot") {
      setBusy(true);
      api.auth
        .forgotPassword(form.email.trim())
        .then(() => setInfo({ text: t("authfix.forgotSent"), tone: "success" }))
        .catch((err) => setError(errorMessage(err, t("common.error"))))
        .finally(() => setBusy(false));
    } else if (mode === "reset") {
      if (form.password.length < 8) {
        setError(t("authfix.pwShort"));
        setErrorField("password");
        return;
      }
      setBusy(true);
      api.auth
        .resetPassword(resetToken ?? "", form.password)
        .then(() => {
          setMode("signin");
          setInfo({ text: t("authfix.resetDone"), tone: "success" });
          // The token is consumed — a refresh must not replay the reset form.
          cleanUrlParams(["reset"]);
        })
        .catch((err) => setError(errorMessage(err, t("common.error"))))
        .finally(() => setBusy(false));
    } else {
      if (form.password.length < 8) {
        setError(t("auth.weakPassword"));
        setErrorField("password");
        return;
      }
      finish(() =>
        api.auth.register({
          email: form.email.trim(),
          password: form.password,
          name: form.name.trim() || form.email.split("@")[0],
          orgName: form.orgName.trim() || undefined,
          inviteToken: inviteToken ?? undefined,
        }),
      ).then((target) => {
        if (target) {
          // Invite + funnel mode consumed — refresh must not replay them.
          cleanUrlParams(["invite", "mode"]);
          router.replace(target);
        }
      });
    }
  };

  const heading = {
    signin: t("auth.signInTitle"),
    signup: t("auth.signUpTitle"),
    forgot: t("authfix.forgotTitle"),
    reset: t("authfix.forgotTitle"),
  }[mode];
  const subheading = {
    signin: t("auth.signInSub"),
    signup: t("auth.signUpSub"),
    forgot: t("authfix.forgotDesc"),
    reset: t("authfix.resetSub"),
  }[mode];

  return (
    <div className="w-full max-w-md">
      {/* Brand anchor + centered heading — standard modal-auth hierarchy. */}
      <div className="text-center">
        <BrandMark size={44} className="mx-auto mb-3 ring-1 ring-border" />
        <h1 className="text-balance text-xl font-bold tracking-tight rtl:tracking-normal">{heading}</h1>
        <p className="mt-1 text-pretty text-sm text-muted-foreground">{subheading}</p>
      </div>

      {verified === "1" && (
        <Feedback tone="success" icon={MailCheck} className="mt-3">
          {t("authfix.verifiedOk")}
        </Feedback>
      )}
      {verified === "0" && (
        <Feedback tone="error" icon={CircleAlert} className="mt-3">
          {t("authfix.verifiedFail")}
        </Feedback>
      )}

      {mode === "signup" && inviteToken && (
        <Feedback tone="info" icon={Users} className="mt-3">
          {t("auth.inviteHint")}
        </Feedback>
      )}

      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
        {/* shadcn Field grammar (ISSUE-072/D24): FieldGroup/Field own the
            label-control-error stack; data-invalid on the Field pairs with
            aria-invalid on the control; FieldError keeps role="alert" and the
            aria-describedby id contract exactly as before. Field-scoped errors
            render under their field (leads-dialog pattern); form-wide errors
            (rate limit, network, wrong 2FA code) stay in the Feedback alert. */}
        <FieldGroup className="gap-4">
        {mode === "signup" && (
          <>
            <Field>
              <FieldLabel htmlFor="auth-name">{t("auth.name")}</FieldLabel>
              <Input id="auth-name" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t("auth.namePh")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="auth-org">{t("auth.orgName")}</FieldLabel>
              <Input id="auth-org" autoComplete="organization" value={form.orgName} onChange={(e) => setForm({ ...form, orgName: e.target.value })} placeholder={t("auth.orgNamePh")} />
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
                className="ps-10 text-start"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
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
                  onClick={() => {
                    setMode("forgot");
                    setError(null);
                    setInfo(null);
                    setErrorField(null);
                  }}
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
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="••••••••"
                aria-invalid={errorField === "password" ? true : undefined}
                aria-describedby={error && errorField === "password" ? "auth-password-error" : undefined}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute end-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                aria-label={t("auth.togglePassword")}
                aria-pressed={showPw}
              >
                {showPw ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
            </div>
            {error && errorField === "password" ? (
              <FieldError id="auth-password-error">{error}</FieldError>
            ) : null}
          </Field>
        )}

        {twoFaNeeded && mode === "signin" && (
          <Field className="rounded-xl border border-primary/30 bg-primary/10 p-3">
            <FieldLabel htmlFor="auth-2fa">{t("authfix.twoFaLoginTitle")}</FieldLabel>
            <div className="relative" dir="ltr">
              <KeyRound className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                id="auth-2fa"
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                className="ps-10 text-start tracking-widest placeholder:tracking-normal"
                maxLength={6}
                required
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.replace(/\D/g, "") })}
                placeholder={t("authfix.twoFaLoginPh")}
                autoFocus
              />
            </div>
          </Field>
        )}

        {/* Form-wide errors only — field-scoped ones render in their Field via
            FieldError above (single source of truth, no double display). */}
        {error && errorField === null && (
          <Feedback tone="error" icon={CircleAlert} id="auth-error">
            {error}
          </Feedback>
        )}
        {info && !error && (
          <Feedback tone={info.tone} icon={info.tone === "success" ? CircleCheck : ShieldCheck}>
            {info.text}
          </Feedback>
        )}
        </FieldGroup>

        <Button type="submit" className="min-h-11 w-full" size="lg" disabled={busy}>
          {busy && <Spinner />}
          {mode === "signin" && t("auth.signIn")}
          {mode === "signup" && t("auth.signUp")}
          {mode === "forgot" && t("authfix.forgotSend")}
          {mode === "reset" && t("authfix.resetDo")}
        </Button>
      </form>

      {/* Forgot-password moved inline next to the password label. */}

      {(mode === "forgot" || mode === "reset") && (
        <p className="mt-3 text-center text-sm">
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setError(null);
              setInfo(null);
              setErrorField(null);
            }}
            className="rounded-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {t("authfix.forgotBack")}
          </button>
        </p>
      )}

      {mode !== "forgot" && mode !== "reset" && (
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {mode === "signin" ? t("auth.noAccount") : t("auth.haveAccount")}{" "}
          <button type="button" onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setError(null); setInfo(null); setErrorField(null); setTwoFaNeeded(false); }} className="rounded-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            {mode === "signin" ? t("auth.signUp") : t("auth.signIn")}
          </button>
        </p>
      )}

      {demoMode && mode !== "forgot" && mode !== "reset" && (
        <>
          {/* Labeled divider via the shadcn Field kit (ISSUE-072) — replaces
              the hand-rolled absolute border-t + overlay label. */}
          <FieldSeparator className="my-5">{t("auth.quickLogin")}</FieldSeparator>
          {/* One click = one persona. Leading role glyph (unique per persona)
              + role name + email keep the grid scannable while manual
              credential entry stays possible (single demo password). */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label={t("auth.quickLogin")}>
            {DEMO_ACCOUNTS.map((acct) => {
              const RoleIcon = DEMO_ROLE_ICONS[acct.role] ?? Sparkles;
              return (
                <button
                  key={acct.role}
                  type="button"
                  disabled={busy}
                  title={acct.email}
                  onClick={() => {
                    setDemoRole(acct.role);
                    finish(() => api.auth.demoLogin(acct.role), acct.landing)
                      .then((target) => {
                        if (target) router.replace(target);
                      })
                      .finally(() => setDemoRole(null));
                  }}
                  className="group flex min-h-[52px] items-center gap-2.5 rounded-xl border bg-card px-2.5 py-2 text-start transition-all hover:border-primary/50 hover:bg-primary/5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 active:scale-[0.99]"
                >
                  <IconChip
                    icon={demoRole === acct.role ? Spinner : RoleIcon}
                    size="sm"
                    className="transition-colors group-hover:bg-primary/15"
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate text-xs font-semibold leading-none">{t(acct.labelKey)}</span>
                    <span className="truncate font-mono text-2xs leading-none text-muted-foreground" dir="ltr">{acct.email}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {/* Demo password as a copy-to-clipboard chip — the credential lives
              right where it's needed instead of a far-away footnote. */}
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText("demo1234");
                  setCopiedPw(true);
                  window.setTimeout(() => setCopiedPw(false), 2000);
                } catch {
                  /* clipboard denied (http) — chip still shows the password */
                }
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border bg-muted/50 px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              aria-label={copiedPw ? t("auth.copied") : `${t("auth.demoPwLabel")} demo1234`}
            >
              <span>{t("auth.demoPwLabel")}</span>
              <code className="font-mono font-semibold text-foreground" dir="ltr">demo1234</code>
              {copiedPw ? <Check className="size-3 text-primary" aria-hidden /> : <Copy className="size-3" aria-hidden />}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Shown when a signed-in user has no organization yet. */
export function CreateOrgPanel() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const setActiveOrg = useApp((s) => s.setActiveOrg);
  const [name, setName] = React.useState("");
  const [industry, setIndustry] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // Once the org creation succeeds we must never call create again —
  // re-submits only retry the ["me"] fetch.
  const createdRef = React.useRef(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      if (!createdRef.current) {
        await api.org.create({ name: name.trim(), industry: industry || undefined });
        createdRef.current = true;
        await qc.invalidateQueries({ queryKey: ["me"] });
      }
      // First submit (or retry after a failed me fetch) — never re-creates the org.
      const me = await qc.fetchQuery({ queryKey: ["me"], queryFn: () => api.auth.me() });
      await qc.cancelQueries({ queryKey: ["me"] });
      qc.setQueryData(["me"], me);
      const m = me.memberships?.find((x) => x.org.id === me.activeOrgId) ?? me.memberships?.[0];
      setActiveOrgClientId(me.activeOrgId ?? null);
      setActiveOrg(m?.org ?? null, m?.role ?? null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-4">
      {/* Brand anchor — this panel renders standalone on a bare full screen
          (signed-in, no org), so it carries the same identity row as auth. */}
      <div className="text-center">
        <BrandMark size={44} className="mx-auto mb-3 ring-1 ring-border" />
        <h2 className="text-balance text-xl font-bold tracking-tight rtl:tracking-normal">{t("auth.creatingOrg")}</h2>
      </div>
      <FieldGroup className="gap-4">
        <Field>
          <FieldLabel htmlFor="org-name">{t("auth.orgName")}</FieldLabel>
          <Input id="org-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder={t("auth.orgNamePh")} />
        </Field>
        <Field>
          <FieldLabel htmlFor="org-industry">{t("auth.industry")}</FieldLabel>
          <Select value={industry} onValueChange={setIndustry}>
          <SelectTrigger id="org-industry" className="w-full">
            <SelectValue placeholder={t("auth.industryPh")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ECOMMERCE">{t("auth.industryEcommerce")}</SelectItem>
            <SelectItem value="REAL_ESTATE">{t("auth.industryRealEstate")}</SelectItem>
            <SelectItem value="SERVICES">{t("auth.industryServices")}</SelectItem>
            <SelectItem value="APPOINTMENTS">{t("auth.industryAppointments")}</SelectItem>
            <SelectItem value="OTHER">{t("auth.industryOther")}</SelectItem>
          </SelectContent>
        </Select>
        </Field>
      </FieldGroup>
      {error && (
        <Feedback tone="error" icon={CircleAlert}>
          {error}
        </Feedback>
      )}
      <Button type="submit" className="w-full" size="lg" disabled={busy || !name.trim()}>
        {busy && <Spinner />}
        {t("auth.createOrg")}
      </Button>
    </form>
  );
}
