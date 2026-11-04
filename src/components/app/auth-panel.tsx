"use client";
import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sparkles, Loader2, Eye, EyeOff, MailCheck } from "lucide-react";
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
  { role: "ADMIN", labelKey: "st.roleAdmin", email: "admin@wasil.ai", landing: "overview" },
  { role: "AGENT_MANAGER", labelKey: "st.roleAgentManager", email: "manager@wasil.ai", landing: "overview" },
  { role: "SUPPORT_AGENT", labelKey: "st.roleSupportAgent", email: "noura@wasil.ai", landing: "inbox" },
  { role: "VIEWER", labelKey: "st.roleViewer", email: "viewer@wasil.ai", landing: "overview" },
];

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

export function AuthPanel() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { setUser, setActiveOrg } = useApp();
  // Deep links: ?invite=TOKEN (team invite) and ?reset=TOKEN (password reset
  // link from the email) and ?verified=1|0 (email-verification outcome).
  const [inviteToken] = React.useState(() => urlParam("invite"));
  const [resetToken] = React.useState(() => urlParam("reset"));
  const [verified] = React.useState(() => urlParam("verified"));
  const [mode, setMode] = React.useState<AuthMode>(resetToken ? "reset" : inviteToken ? "signup" : "signin");
  const [form, setForm] = React.useState({ email: "", password: "", name: "", orgName: "", code: "" });
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);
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
    cleanUrlParams(["verified", "reset"]);
  }, []);

  const applyMe = async (me: MeResponse, preferredView?: View) => {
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
  };

  const finish = async (fn: () => Promise<AuthUser>, preferredView?: View) => {
    setBusy(true);
    setError(null);
    setErrorField(null);
    try {
      await fn();
      setTwoFaNeeded(false);
      await applyMe(await api.auth.me(), preferredView);
    } catch (e) {
      if (e instanceof ApiError && e.code === "TWO_FA_REQUIRED") {
        // Correct password — now ask for the authenticator code.
        setTwoFaNeeded(true);
        setInfo(e.message);
        setError(null);
        setErrorField(null);
      } else {
        setError(errorMessage(e, t("common.error")));
        setErrorField(authErrorField(e));
      }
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
      finish(() => api.auth.login(form.email.trim(), form.password, twoFaNeeded ? form.code.trim() : undefined));
    } else if (mode === "forgot") {
      setBusy(true);
      api.auth
        .forgotPassword(form.email.trim())
        .then(() => setInfo(t("authfix.forgotSent")))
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
          setInfo(t("authfix.resetDone"));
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
      );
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
    reset: t("authfix.forgotDesc"),
  }[mode];

  return (
    <div className="w-full max-w-sm">
      <h2 className="text-xl font-bold">{heading}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{subheading}</p>

      {verified === "1" && (
        <p className="mt-3 flex items-center gap-2 rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary" role="status">
          <MailCheck className="size-4 shrink-0" aria-hidden />
          {t("authfix.verifiedOk")}
        </p>
      )}
      {verified === "0" && (
        <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          {t("authfix.verifiedFail")}
        </p>
      )}

      {mode === "signup" && inviteToken && (
        <p className="mt-3 rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary" role="status">
          {t("auth.inviteHint")}
        </p>
      )}

      <form onSubmit={submit} className="mt-6 space-y-4">
        {mode === "signup" && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="auth-name">{t("auth.name")}</Label>
              <Input id="auth-name" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t("auth.namePh")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="auth-org">{t("auth.orgName")}</Label>
              <Input id="auth-org" value={form.orgName} onChange={(e) => setForm({ ...form, orgName: e.target.value })} placeholder={t("auth.orgNamePh")} />
            </div>
          </>
        )}

        {mode !== "reset" && (
          <div className="space-y-1.5">
            <Label htmlFor="auth-email">{t("auth.email")}</Label>
            <Input
              id="auth-email"
              type="email"
              required
              dir="ltr"
              autoComplete="email"
              className="text-start"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="name@company.sa"
              aria-invalid={errorField === "email" ? true : undefined}
              aria-describedby={error && errorField === "email" ? "auth-error" : undefined}
            />
          </div>
        )}

        {(mode === "signin" || mode === "signup" || mode === "reset") && (
          <div className="space-y-1.5">
            <Label htmlFor="auth-password">{mode === "reset" ? t("authfix.resetNew") : t("auth.password")}</Label>
            {/* dir="ltr" on the wrapper: the input inside is LTR, so the eye
                button's `end-*` and the input's `pe-*` must resolve against the
                same direction — under page RTL they used to disagree (padding
                reserved on the right, button rendered at the left, overlapping
                the typed password). */}
            <div className="relative" dir="ltr">
              <Input
                id="auth-password"
                type={showPw ? "text" : "password"}
                required
                dir="ltr"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                minLength={mode === "signin" ? undefined : 8}
                className="text-start pe-10"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="••••••••"
                aria-invalid={errorField === "password" ? true : undefined}
                aria-describedby={error && errorField === "password" ? "auth-error" : undefined}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute end-0.5 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
                aria-label={t("auth.togglePassword")}
                aria-pressed={showPw}
              >
                {showPw ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
            </div>
          </div>
        )}

        {twoFaNeeded && mode === "signin" && (
          <div className="space-y-1.5">
            <Label htmlFor="auth-2fa">{t("authfix.twoFaLoginTitle")}</Label>
            <Input
              id="auth-2fa"
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              className="text-start tracking-widest"
              maxLength={6}
              required
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.replace(/\D/g, "") })}
              placeholder={t("authfix.twoFaLoginPh")}
              autoFocus
            />
          </div>
        )}

        {error && (
          <p id="auth-error" role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        {info && !error && (
          <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm text-foreground">
            {info}
          </p>
        )}

        <Button type="submit" className="w-full" size="lg" disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          {mode === "signin" && t("auth.signIn")}
          {mode === "signup" && t("auth.signUp")}
          {mode === "forgot" && t("authfix.forgotSend")}
          {mode === "reset" && t("authfix.resetDo")}
        </Button>
      </form>

      {mode === "signin" && !twoFaNeeded && (
        <p className="mt-3 text-center text-sm">
          <button
            type="button"
            onClick={() => {
              setMode("forgot");
              setError(null);
              setInfo(null);
              setErrorField(null);
            }}
            className="text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
          >
            {t("authfix.forgotTitle")}
          </button>
        </p>
      )}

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
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t("authfix.forgotBack")}
          </button>
        </p>
      )}

      {mode !== "forgot" && mode !== "reset" && (
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {mode === "signin" ? t("auth.noAccount") : t("auth.haveAccount")}{" "}
          <button type="button" onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setError(null); setInfo(null); setErrorField(null); setTwoFaNeeded(false); }} className="font-semibold text-primary underline-offset-4 hover:underline">
            {mode === "signin" ? t("auth.signUp") : t("auth.signIn")}
          </button>
        </p>
      )}

      {demoMode && mode !== "forgot" && mode !== "reset" && (
        <>
          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
            <span className="relative mx-auto block w-fit bg-card px-3 text-xs text-muted-foreground">{t("auth.quickLogin")}</span>
          </div>
          {/* One click = one persona. Buttons show the role and its email so
              manual credential entry stays possible (single demo password). */}
          <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
            {DEMO_ACCOUNTS.map((acct) => (
              <button
                key={acct.role}
                type="button"
                disabled={busy}
                onClick={() => finish(() => api.auth.demoLogin(acct.role), acct.landing)}
                className="group flex min-h-11 flex-col items-start justify-center gap-0.5 rounded-lg border bg-card px-3 py-2 text-start transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <span className="flex w-full items-center gap-1.5 text-sm font-medium">
                  <Sparkles className="size-3.5 shrink-0 text-primary" aria-hidden />
                  {t(acct.labelKey)}
                </span>
                <span className="w-full truncate font-mono text-[11px] text-muted-foreground" dir="ltr">{acct.email}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-center text-xs text-muted-foreground">{t("auth.demoPw")}</p>
        </>
      )}
    </div>
  );
}

/** Shown when a signed-in user has no organization yet. */
export function CreateOrgPanel() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { setActiveOrg } = useApp();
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
    <form onSubmit={submit} className="w-full max-w-sm space-y-4">
      <div>
        <h2 className="text-xl font-bold">{t("auth.creatingOrg")}</h2>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="org-name">{t("auth.orgName")}</Label>
        <Input id="org-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder={t("auth.orgNamePh")} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="org-industry">{t("auth.industry")}</Label>
        <Select value={industry} onValueChange={setIndustry}>
          <SelectTrigger id="org-industry" className="w-full" aria-label={t("auth.industry")}>
            <SelectValue placeholder="—" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ECOMMERCE">{t("auth.industryEcommerce")}</SelectItem>
            <SelectItem value="REAL_ESTATE">{t("auth.industryRealEstate")}</SelectItem>
            <SelectItem value="SERVICES">{t("auth.industryServices")}</SelectItem>
            <SelectItem value="APPOINTMENTS">{t("auth.industryAppointments")}</SelectItem>
            <SelectItem value="OTHER">{t("auth.industryOther")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" size="lg" disabled={busy || !name.trim()}>
        {busy && <Loader2 className="size-4 animate-spin" />}
        {t("auth.createOrg")}
      </Button>
    </form>
  );
}
