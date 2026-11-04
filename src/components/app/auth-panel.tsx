"use client";
import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sparkles, Loader2, Eye, EyeOff } from "lucide-react";
import { api, errorMessage, setActiveOrgClientId, ApiError } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import type { AuthUser, MeResponse } from "@/lib/types";

/**
 * Which field a sign-in/up failure belongs to. Wrong-credential errors
 * (UNAUTHORIZED — the server deliberately returns one generic message for an
 * unknown email AND a wrong password, so it can never mark the email) point at
 * the password field; email-shape failures (zod VALIDATION) and sign-up email
 * collisions (CONFLICT) point at the email field. Everything else (rate
 * limit, network, internal) is form-wide and marks neither input.
 */
function authErrorField(e: unknown): "email" | "password" | null {
  if (!(e instanceof ApiError)) return null;
  if (e.code === "UNAUTHORIZED") return "password";
  if (e.code === "CONFLICT" || e.code === "VALIDATION") return "email";
  return null;
}

export function AuthPanel() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { setUser, setActiveOrg } = useApp();
  // Invite deep-link (?invite=TOKEN): jump straight to sign-up and pass the
  // token through registration so the invite is consumed on account creation.
  const [inviteToken] = React.useState(() => {
    try {
      return new URLSearchParams(window.location.search).get("invite");
    } catch {
      return null;
    }
  });
  const [mode, setMode] = React.useState<"signin" | "signup">(inviteToken ? "signup" : "signin");
  const [form, setForm] = React.useState({ email: "", password: "", name: "", orgName: "" });
  const [error, setError] = React.useState<string | null>(null);
  // Which input the current error belongs to — drives per-field aria-invalid
  // (wrong-credential errors mark the password, never the email).
  const [errorField, setErrorField] = React.useState<"email" | "password" | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [showPw, setShowPw] = React.useState(false);

  const applyMe = async (me: MeResponse) => {
    // Cancel any stale in-flight ["me"] fetch first — if it resolved after this
    // setQueryData it would overwrite the fresh session and bounce the user out.
    await qc.cancelQueries({ queryKey: ["me"] });
    qc.setQueryData(["me"], me);
    setUser(me.user);
    const m = me.memberships?.find((x) => x.org.id === me.activeOrgId) ?? me.memberships?.[0];
    setActiveOrgClientId(me.activeOrgId ?? null);
    setActiveOrg(m?.org ?? null, m?.role ?? null);
  };

  const finish = async (fn: () => Promise<AuthUser>) => {
    setBusy(true);
    setError(null);
    setErrorField(null);
    try {
      await fn();
      await applyMe(await api.auth.me());
    } catch (e) {
      setError(errorMessage(e, t("common.error")));
      setErrorField(authErrorField(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "signin") {
      finish(() => api.auth.login(form.email.trim(), form.password));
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

  return (
    <div className="w-full max-w-sm">
      <h2 className="text-xl font-bold">{mode === "signin" ? t("auth.signInTitle") : t("auth.signUpTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{mode === "signin" ? t("auth.signInSub") : t("auth.signUpSub")}</p>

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
        <div className="space-y-1.5">
          <Label htmlFor="auth-password">{t("auth.password")}</Label>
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
              minLength={mode === "signup" ? 8 : undefined}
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

        {error && (
          <p id="auth-error" role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        <Button type="submit" className="w-full" size="lg" disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          {mode === "signin" ? t("auth.signIn") : t("auth.signUp")}
        </Button>
      </form>

      {/* No self-serve reset flow exists — point users at their workspace owner. */}
      <p className="mt-3 text-center text-xs text-muted-foreground">{t("shellfix.forgot")}</p>

      <p className="mt-4 text-center text-sm text-muted-foreground">
        {mode === "signin" ? t("auth.noAccount") : t("auth.haveAccount")}{" "}
        <button type="button" onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setError(null); setErrorField(null); }} className="font-semibold text-primary underline-offset-4 hover:underline">
          {mode === "signin" ? t("auth.signUp") : t("auth.signIn")}
        </button>
      </p>

      <div className="relative my-5">
        <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
        <span className="relative mx-auto block w-fit bg-card px-3 text-xs text-muted-foreground">{t("auth.demoHint")}</span>
      </div>
      <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={() => finish(() => api.auth.demoLogin())}>
        <Sparkles className="size-4 text-primary" />
        {t("auth.demoLogin")}
      </Button>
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
