"use client";
/* ─────────────────────────── Workspace ─────────────────────────── */

import * as React from "react";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { planOf } from "@/lib/plans";
import { SectionCard, Spinner } from "@/components/shared/ui-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

// One industry taxonomy across the app: signup (auth-panel) and the agent
// wizard use ECOMMERCE/REAL_ESTATE/SERVICES/APPOINTMENTS/OTHER — settings used
// to own a DIFFERENT set (RETAIL, RESTAURANTS, …), so orgs created via signup
// rendered a raw "ECOMMERCE" enum in this trigger. The canonical five come
// first; the legacy values stay selectable so pre-existing orgs keep a label.
const INDUSTRIES = [
  "ECOMMERCE",
  "REAL_ESTATE",
  "SERVICES",
  "APPOINTMENTS",
  "OTHER",
  "RETAIL",
  "RESTAURANTS",
  "HEALTH",
  "EDUCATION",
  "TECH",
] as const;
const INDUSTRY_LABEL: Record<string, string> = {
  ECOMMERCE: "auth.industryEcommerce",
  REAL_ESTATE: "auth.industryRealEstate",
  SERVICES: "auth.industryServices",
  APPOINTMENTS: "auth.industryAppointments",
  OTHER: "auth.industryOther",
  RETAIL: "st.indRetail",
  RESTAURANTS: "st.indRestaurants",
  HEALTH: "st.indHealth",
  EDUCATION: "st.indEducation",
  TECH: "st.indTech",
};

export function WorkspaceTab() {
  const { t, lang, setLang } = useI18n();
  const activeOrg = useApp((s) => s.activeOrg);
  const activeRole = useApp((s) => s.activeRole);
  const setActiveOrg = useApp((s) => s.setActiveOrg);
  const setSettingsDirty = useApp((s) => s.setSettingsDirty);
  const qc = useQueryClient();
  const isAdmin = can(activeRole, "ADMIN");

  const [name, setName] = useState(activeOrg?.name ?? "");
  const [industry, setIndustry] = useState(activeOrg?.industry ?? "");
  const [website, setWebsite] = useState(activeOrg?.website ?? "");
  const [description, setDescription] = useState(activeOrg?.description ?? "");
  // (Org-switch staleness is handled by the parent's key={orgId} remount —
  // the form reseeds from the newly active org without an effect.)

  // Report unsaved edits to the shell: navigating away unmounts this view and
  // would silently drop typed input — navigate() now asks before discarding.
  const dirty =
    !!activeOrg &&
    (name !== (activeOrg.name ?? "") ||
      industry !== (activeOrg.industry ?? "") ||
      website !== (activeOrg.website ?? "") ||
      description !== (activeOrg.description ?? ""));
  React.useEffect(() => {
    setSettingsDirty(dirty);
    return () => setSettingsDirty(false);
  }, [dirty, setSettingsDirty]);

  const update = useMutation({
    mutationFn: (data: Parameters<typeof api.org.update>[0]) => api.org.update(data),
    onSuccess: (res) => {
      setActiveOrg(res.org, activeRole);
      toast.success(t("common.success"), { description: t("st.savedToast") });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  if (!activeOrg) return null;
  const plan = planOf(activeOrg.plan);
  const knownIndustry = industry && (INDUSTRIES as readonly string[]).includes(industry);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <SectionCard title={t("st.wsTitle")} className="lg:col-span-2">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isAdmin || !name.trim()) return;
            update.mutate({ name: name.trim(), industry, website, description });
          }}
        >
          {/* Field grammar — one form-control family app-wide (security-tab
              contract); Label+div stacks were the last holdout. */}
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="ws-name">{t("st.wsName")}</FieldLabel>
              <Input id="ws-name" value={name} onChange={(e) => setName(e.target.value)} disabled={!isAdmin} required />
            </Field>
            <Field>
              <FieldLabel htmlFor="ws-industry">{t("st.wsIndustry")}</FieldLabel>
              <Select value={industry} onValueChange={setIndustry} disabled={!isAdmin}>
                <SelectTrigger id="ws-industry" className="w-full">
                  <SelectValue placeholder={t("st.wsIndustry")} />
                </SelectTrigger>
                <SelectContent>
                  {INDUSTRIES.map((ind) => (
                    <SelectItem key={ind} value={ind}>
                      {t(INDUSTRY_LABEL[ind])}
                    </SelectItem>
                  ))}
                  {industry && !knownIndustry ? <SelectItem value={industry}>{industry}</SelectItem> : null}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="ws-website">{t("st.wsWebsite")}</FieldLabel>
              <Input id="ws-website" dir="ltr" type="url" value={website} onChange={(e) => setWebsite(e.target.value)} disabled={!isAdmin} placeholder="https://" className="text-start" />
            </Field>
            <Field>
              <FieldLabel htmlFor="ws-locale">{t("st.wsLocale")}</FieldLabel>
              <Select
                value={activeOrg.locale}
                onValueChange={(v) => {
                  if (!isAdmin) return;
                  // This control is labeled "Interface language" — it must
                  // actually switch the UI language, not just persist the org
                  // default for new members.
                  if (v === "ar" || v === "en") setLang(v);
                  update.mutate({ locale: v });
                }}
                disabled={!isAdmin}
              >
                <SelectTrigger id="ws-locale" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ar">{t("st.localeAr")}</SelectItem>
                  <SelectItem value="en">{t("st.localeEn")}</SelectItem>
                </SelectContent>
              </Select>
              {/* The switch calls setLang() immediately — say so next to the
                  control instead of surprising the user on save. */}
              <FieldDescription>{t("settingsfix.localeInstant")}</FieldDescription>
            </Field>
          </FieldGroup>
          <Field>
            <FieldLabel htmlFor="ws-desc">{t("st.wsDescription")}</FieldLabel>
            <Textarea
              id="ws-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={!isAdmin}
              rows={3}
              maxLength={400}
              placeholder={t("st.wsDescriptionPh")}
            />
            {/* Live counter — the hard cap is silent otherwise. */}
            <p className="text-xs tabular-nums text-muted-foreground">{description.length} / 400</p>
          </Field>
          {isAdmin ? (
            <Button type="submit" disabled={update.isPending || !name.trim()}>
              {update.isPending ? <Spinner aria-hidden /> : null}
              {t("st.save")}
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">{t("st.viewerNote")}</p>
          )}
        </form>
      </SectionCard>

      <SectionCard title={t("st.identity")}>
        <dl className="flex flex-col gap-4 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">{t("st.identity")}</dt>
            <dd dir="ltr" className="mt-0.5 text-start font-medium tabular-nums">{activeOrg.slug}</dd>
          </div>
          {/* Row dividers are CSS borders on the div groups (not <Separator/>):
              a decorative Separator renders role="none", which is not a legal
              <dl> child (axe definition-list). HTML validity > primitive
              dogma — same precedent as count chips inside <button>. */}
          <div className="border-t border-border/70 pt-4">
            <dt className="text-xs text-muted-foreground">{t("st.planLabel")}</dt>
            <dd className="mt-1">
              <Badge variant="secondary">{lang === "ar" ? plan.nameAr : plan.nameEn}</Badge>
            </dd>
          </div>
          <div className="border-t border-border/70 pt-4">
            <dt className="text-xs text-muted-foreground">{t("st.timezoneLabel")}</dt>
            <dd className="mt-0.5 font-medium">{t("st.timezoneValue")}</dd>
            <dd className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Building2 className="size-3.5" />
              {t("st.tzNote")}
            </dd>
          </div>
        </dl>
      </SectionCard>
    </div>
  );
}
