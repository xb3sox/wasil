"use client";
import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sparkles, Loader2 } from "lucide-react";
import { api, errorMessage, setActiveOrgClientId } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import type { AuthUser, MeResponse } from "@/lib/types";

export function AuthPanel() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { setUser, setActiveOrg } = useApp();
  const [mode, setMode] = React.useState<"signin" | "signup">("signin");
  const [form, setForm] = React.useState({ email: "", password: "", name: "", orgName: "" });
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const applyMe = (me: MeResponse) => {
    qc.setQueryData(["me"], me);
    setUser(me.user);
    const m = me.memberships?.find((x) => x.org.id === me.activeOrgId) ?? me.memberships?.[0];
    setActiveOrgClientId(me.activeOrgId ?? null);
    setActiveOrg(m?.org ?? null, m?.role ?? null);
  };

  const finish = async (fn: () => Promise<AuthUser>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      applyMe(await api.auth.me());
    } catch (e) {
      setError(errorMessage(e, t("common.error")));
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "signin") {
      finish(() => api.auth.login(form.email.trim(), form.password));
    } else {
      if (form.password.length < 8) return setError(t("auth.weakPassword"));
      finish(() => api.auth.register({ email: form.email.trim(), password: form.password, name: form.name.trim() || form.email.split("@")[0], orgName: form.orgName.trim() || undefined }));
    }
  };

  return (
    <div className="w-full max-w-sm">
      <h2 className="text-xl font-bold">{mode === "signin" ? t("auth.signInTitle") : t("auth.signUpTitle")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{mode === "signin" ? t("auth.signInSub") : t("auth.signUpSub")}</p>

      <form onSubmit={submit} className="mt-6 space-y-4">
        {mode === "signup" && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="auth-name">{t("auth.name")}</Label>
              <Input id="auth-name" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="سارة العتيبي" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="auth-org">{t("auth.orgName")}</Label>
              <Input id="auth-org" value={form.orgName} onChange={(e) => setForm({ ...form, orgName: e.target.value })} placeholder={t("auth.orgNamePh")} />
            </div>
          </>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="auth-email">{t("auth.email")}</Label>
          <Input id="auth-email" type="email" required dir="ltr" autoComplete="email" className="text-start" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@company.sa" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="auth-password">{t("auth.password")}</Label>
          <Input id="auth-password" type="password" required dir="ltr" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={mode === "signup" ? 8 : undefined} className="text-start" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••" />
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        <Button type="submit" className="w-full" size="lg" disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          {mode === "signin" ? t("auth.signIn") : t("auth.signUp")}
        </Button>
      </form>

      <p className="mt-4 text-center text-sm text-muted-foreground">
        {mode === "signin" ? t("auth.noAccount") : t("auth.haveAccount")}{" "}
        <button type="button" onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setError(null); }} className="font-semibold text-primary underline-offset-4 hover:underline">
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

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await api.org.create({ name: name.trim(), industry: industry || undefined });
      const me = await api.auth.me();
      qc.setQueryData(["me"], me);
      const m = me.memberships?.[0];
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
        <Label htmlFor="org-industry">النشاط (اختياري)</Label>
        <select
          id="org-industry"
          value={industry}
          onChange={(e) => setIndustry(e.target.value)}
          className="h-9 w-full rounded-md border bg-background px-3 text-sm"
        >
          <option value="">—</option>
          <option value="ECOMMERCE">تجارة إلكترونية</option>
          <option value="REAL_ESTATE">عقارات</option>
          <option value="SERVICES">خدمات مهنية</option>
          <option value="APPOINTMENTS">مواعيد وحجوزات</option>
          <option value="OTHER">أخرى</option>
        </select>
      </div>
      {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" size="lg" disabled={busy || !name.trim()}>
        {busy && <Loader2 className="size-4 animate-spin" />}
        {t("auth.createOrg")}
      </Button>
    </form>
  );
}
