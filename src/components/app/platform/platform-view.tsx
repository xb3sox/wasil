"use client";
// Platform operations — Wasil-staff console: org-wide KPIs, tenant management
// (plan changes, suspend/unsuspend) and the recent platform audit feed.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, Ban, Bot, Building2, FlaskConical, MessageSquare, MessagesSquare, RefreshCw, Users,
} from "lucide-react";
import type { PlanId, PlatformTenant } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { PLANS, planOf } from "@/lib/plans";
import { fmtDate, fmtDateTime, fmtNumber, fmtRelative } from "@/lib/format";
import {
  EmptyState, PageHeader, PageSpinner, SectionCard, Spinner, StatCard, destructiveDialogAction,
} from "@/components/shared/ui-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";

type OrgActionInput = { orgId: string; action: "SET_PLAN" | "SUSPEND" | "UNSUSPEND"; plan?: string };

const PLAN_KEYS = Object.keys(PLANS) as PlanId[];

/** Status of a tenant row: suspended wins, then trial, then active. */
function tenantStatus(tn: PlatformTenant): "suspended" | "trial" | "active" {
  if (tn.suspendedAt) return "suspended";
  if (tn.plan === "TRIAL") return "trial";
  return "active";
}

export function PlatformView() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const user = useApp((s) => s.user);
  const [search, setSearch] = useState("");

  const overview = useQuery({
    queryKey: ["platform", "overview"],
    queryFn: api.platform.overview,
  });

  // One mutation drives plan changes + suspend/unsuspend — per-row pending is
  // derived from variables so only the touched row's controls disable.
  const orgAction = useMutation({
    mutationFn: (body: OrgActionInput) => api.platform.orgAction(body),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["platform", "overview"] });
      if (v.action === "SET_PLAN") {
        // Instant-apply is deliberate for staff ops (suspend keeps its own
        // confirm); the toast is the audit trail users see, and a failed
        // PATCH reverts the Select via the refetch above.
        const tn = tenants.find((x) => x.id === v.orgId);
        if (tn && v.plan) {
          toast(t("pl.planSet", { name: tn.name, plan: planName(v.plan) }));
        }
      }
    },
    onError: (err) =>
      toast.error(t("pl.actionFailed"), { description: errorMessage(err) }),
  });

  const k = overview.data?.kpis;
  const tenants = overview.data?.tenants ?? [];
  const q = search.trim().toLowerCase();
  const filtered = q
    ? tenants.filter((tn) => tn.name.toLowerCase().includes(q) || tn.slug.toLowerCase().includes(q))
    : tenants;
  const planName = (p: string) => {
    const def = planOf(p);
    return lang === "ar" ? def.nameAr : def.nameEn;
  };

  return (
    <div className="flex flex-col gap-6" data-view="platform">
      <PageHeader title={t("pl.title")} subtitle={t("pl.subtitle")} />

      {overview.isPending ? (
        <PageSpinner label={t("common.loading")} />
      ) : overview.isError ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-destructive">
          <AlertTriangle className="size-4" aria-hidden />
          <span>{errorMessage(overview.error)}</span>
          <Button variant="outline" size="sm" onClick={() => void overview.refetch()}>
            <RefreshCw className="size-3.5" aria-hidden />
            {t("common.retry")}
          </Button>
        </div>
      ) : (
        <>
          {/* KPI row — 7 cards, wraps naturally on smaller breakpoints */}
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
            <StatCard label={t("pl.kpiOrgs")} value={fmtNumber(k?.orgs ?? 0, lang)} icon={Building2} />
            <StatCard label={t("pl.kpiUsers")} value={fmtNumber(k?.users ?? 0, lang)} icon={Users} />
            <StatCard label={t("pl.kpiAgents")} value={fmtNumber(k?.agents ?? 0, lang)} icon={Bot} />
            <StatCard label={t("pl.kpiConversations")} value={fmtNumber(k?.conversations30d ?? 0, lang)} icon={MessagesSquare} />
            <StatCard label={t("pl.kpiMessages")} value={fmtNumber(k?.messages30d ?? 0, lang)} icon={MessageSquare} />
            <StatCard label={t("pl.kpiSuspended")} value={fmtNumber(k?.suspended ?? 0, lang)} icon={Ban} />
            <StatCard label={t("pl.kpiTrialing")} value={fmtNumber(k?.trialing ?? 0, lang)} icon={FlaskConical} />
          </div>

          <SectionCard
            title={t("pl.tenants")}
            actions={
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("pl.searchPh")}
                className="h-9 w-full sm:w-64"
                aria-label={t("pl.searchPh")}
              />
            }
          >
            <div className="scroll-slim overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("pl.tenant")}</TableHead>
                    <TableHead>{t("pl.plan")}</TableHead>
                    <TableHead className="tabular-nums">{t("pl.members")}</TableHead>
                    <TableHead className="tabular-nums">{t("pl.agentsCol")}</TableHead>
                    <TableHead className="tabular-nums">{t("pl.msgs30")}</TableHead>
                    <TableHead>{t("pl.created")}</TableHead>
                    <TableHead>{t("pl.status")}</TableHead>
                    <TableHead className="text-end" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">—</TableCell>
                    </TableRow>
                  ) : (
                    filtered.map((tn) => {
                      const rowPending = orgAction.isPending && orgAction.variables?.orgId === tn.id;
                      const status = tenantStatus(tn);
                      return (
                        <TableRow key={tn.id}>
                          <TableCell>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-sm font-medium" dir="auto">{tn.name}</span>
                                {tn.isDemo ? (
                                  <Badge variant="secondary" className="px-1.5 py-0 text-3xs">{t("pl.demoTag")}</Badge>
                                ) : null}
                                {status === "suspended" ? (
                                  <Badge variant="destructive" className="px-1.5 py-0 text-3xs">{t("pl.suspended")}</Badge>
                                ) : status === "trial" ? (
                                  <Badge variant="warning" className="px-1.5 py-0 text-3xs">{t("pl.trial")}</Badge>
                                ) : null}
                              </div>
                              <div dir="ltr" className="truncate text-xs text-muted-foreground text-start">{tn.slug}</div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Select
                              value={tn.plan}
                              onValueChange={(v) => orgAction.mutate({ orgId: tn.id, action: "SET_PLAN", plan: v })}
                              disabled={rowPending}
                            >
                              <SelectTrigger size="sm" className="w-36" aria-label={t("pl.setPlan")}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {PLAN_KEYS.map((p) => (
                                  <SelectItem key={p} value={p}>{planName(p)}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell className="tabular-nums">{fmtNumber(tn.members, lang)}</TableCell>
                          <TableCell className="tabular-nums">{fmtNumber(tn.agents, lang)}</TableCell>
                          <TableCell className="tabular-nums">{fmtNumber(tn.messages30d, lang)}</TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(tn.createdAt, lang)}</TableCell>
                          <TableCell>
                            {status === "suspended" ? (
                              <Badge variant="destructive">{t("pl.suspended")}</Badge>
                            ) : status === "trial" ? (
                              <Badge variant="warning">{t("pl.trial")}</Badge>
                            ) : (
                              <Badge variant="success">{t("pl.active")}</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-end">
                            <div className="flex items-center justify-end gap-2">
                              {tn.suspendedAt ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={rowPending}
                                  onClick={() => orgAction.mutate({ orgId: tn.id, action: "UNSUSPEND" })}
                                >
                                  {rowPending ? <Spinner /> : null}
                                  {t("pl.unsuspend")}
                                </Button>
                              ) : (
                                <AlertDialog>
                                  <AlertDialogTrigger asChild>
                                    {/* span carries the tooltip — a disabled button swallows pointer events */}
                                    <span title={tn.isDemo ? t("pl.demoProtected") : undefined} className="inline-flex">
                                      <Button variant="destructive" size="sm" disabled={tn.isDemo || rowPending}>
                                        {t("pl.suspend")}
                                      </Button>
                                    </span>
                                  </AlertDialogTrigger>
                                  <AlertDialogContent>
                                    <AlertDialogHeader>
                                      <AlertDialogTitle>{t("pl.suspendConfirmTitle")}</AlertDialogTitle>
                                      <AlertDialogDescription>{t("pl.suspendConfirmDesc")}</AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                      <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                                      <AlertDialogAction
                                        className={destructiveDialogAction}
                                        disabled={rowPending}
                                        onClick={() => orgAction.mutate({ orgId: tn.id, action: "SUSPEND" })}
                                      >
                                        {rowPending ? <Spinner /> : null}
                                        {t("pl.suspend")}
                                      </AlertDialogAction>
                                    </AlertDialogFooter>
                                  </AlertDialogContent>
                                </AlertDialog>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </SectionCard>

          <SectionCard title={t("pl.audit")}>
            {!overview.data.recentAudit.length ? (
              <EmptyState title={t("pl.auditEmpty")} />
            ) : (
              <ul className="scroll-slim max-h-96 divide-y overflow-y-auto">
                {overview.data.recentAudit.map((row) => {
                  const actor = row.actorRef
                    ? row.actorRef === user?.email
                      ? t("pl.you")
                      : row.actorRef
                    : null;
                  return (
                    <li key={row.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Badge variant="outline" dir="ltr" className="shrink-0 font-medium">{row.action}</Badge>
                        <div className="min-w-0">
                          <div className="truncate text-sm" dir="auto">{row.orgName ?? "—"}</div>
                          {actor ? (
                            <div className="truncate text-xs text-muted-foreground" dir="auto">{actor}</div>
                          ) : null}
                        </div>
                      </div>
                      <span
                        className="shrink-0 text-xs tabular-nums text-muted-foreground"
                        title={fmtDateTime(row.createdAt, lang)}
                      >
                        {fmtRelative(row.createdAt, lang)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>
        </>
      )}
    </div>
  );
}
