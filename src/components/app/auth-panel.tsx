"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Spinner } from "@/components/shared/ui-bits";
import { BrandMark } from "@/components/shared/brand-mark";
import { MailCheck, CircleAlert, CircleCheck, ShieldCheck, Users } from "lucide-react";
import { api, errorMessage, setActiveOrgClientId, ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useApp, viewToQuery, type View } from "@/lib/store";
import type { AuthUser, MeResponse } from "@/lib/types";
import { authErrorField, cleanUrlParams, urlParam } from "./auth/url-params";
import { Feedback } from "./auth/feedback";
import { AuthFields, type AuthMode } from "./auth/auth-fields";
import { DemoPanel } from "./auth/demo-panel";

export { CreateOrgPanel } from "./auth/create-org-panel";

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

  // Demo personas sign in through the same finish() flow — DemoPanel owns the
  // per-button spinner state, the orchestrator owns session + navigation.
  const demoLogin = (role: string, landing: View): Promise<string | null> =>
    finish(() => api.auth.demoLogin(role), landing).then((target) => {
      if (target) router.replace(target);
      return target;
    });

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

      {/* Keyed by mode: switching signin/signup/forgot/reset plays one quiet
          fade/slide (reduced-motion blanket zeroes it). aria-busy announces
          the submit window to assistive tech. */}
      <form key={mode} onSubmit={submit} aria-busy={busy} className="mt-6 flex animate-in flex-col gap-4 fade-in slide-in-from-bottom-1 duration-200">
        {/* shadcn Field grammar (ISSUE-072/D24): FieldGroup/Field own the
            label-control-error stack; data-invalid on the Field pairs with
            aria-invalid on the control; FieldError keeps role="alert" and the
            aria-describedby id contract exactly as before. Field-scoped errors
            render under their field (leads-dialog pattern); form-wide errors
            (rate limit, network, wrong 2FA code) stay in the Feedback alert. */}
        <FieldGroup className="gap-4">
        <AuthFields
          mode={mode}
          form={form}
          onFormChange={setForm}
          error={error}
          errorField={errorField}
          showPw={showPw}
          onToggleShowPw={() => setShowPw((v) => !v)}
          twoFaNeeded={twoFaNeeded}
          onForgotClick={() => {
            setMode("forgot");
            setError(null);
            setInfo(null);
            setErrorField(null);
          }}
        />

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
            className="-mx-2 inline-flex min-h-11 items-center rounded-sm px-2 py-2 font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {t("authfix.forgotBack")}
          </button>
        </p>
      )}

      {mode !== "forgot" && mode !== "reset" && (
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {mode === "signin" ? t("auth.noAccount") : t("auth.haveAccount")}{" "}
          <button type="button" onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setError(null); setInfo(null); setErrorField(null); setTwoFaNeeded(false); }} className="-mx-2 inline-flex min-h-11 items-center rounded-sm px-2 py-2 font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            {mode === "signin" ? t("auth.signUp") : t("auth.signIn")}
          </button>
        </p>
      )}

      {demoMode && mode !== "forgot" && mode !== "reset" && (
        <DemoPanel busy={busy} onDemoLogin={demoLogin} />
      )}
    </div>
  );
}
