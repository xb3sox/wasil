"use client";
import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/shared/ui-bits";
import { BrandMark } from "@/components/shared/brand-mark";
import { CircleAlert } from "lucide-react";
import { api, errorMessage, setActiveOrgClientId } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { Feedback } from "./feedback";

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
      {/* Escape hatch (ISSUE-107): a signed-in user without an org (expired or
          mistyped invite) was trapped on this screen — sign out like /login
          allows switching accounts. */}
      <button
        type="button"
        onClick={async () => {
          try {
            await api.auth.logout();
          } finally {
            window.location.href = "/login";
          }
        }}
        className="mx-auto mt-1 min-h-11 px-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-9"
      >
        {t("auth.signOut")}
      </button>
    </form>
  );
}
