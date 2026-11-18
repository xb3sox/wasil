"use client";
// Platform operations — Wasil-staff console: org-wide KPIs, tenant management
// (plan changes, suspend/unsuspend) and the recent platform audit feed.
import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Bot, Building2, MessageSquare, MessagesSquare, ShieldAlert, Users,
} from "lucide-react";
import type { PlanId, PlatformTenant } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { PLANS, planOf } from "@/lib/plans";
import { fmtDate, fmtDateTime, fmtNumber, fmtRelative } from "@/lib/format";
import {
  EmptyState, PageHeader, SectionCard, Spinner, destructiveDialogAction, ErrRetry,
} from "@/components/shared/ui-bits";
import { StatCard } from "@/components/shared/stat-card";
import { DataTable } from "@/components/shared/data-table";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";

type OrgActionInput = { orgId: string; action: "SET_PLAN" | "SUSPEND" | "UNSUSPEND"; plan?: string };

const PLAN_KEYS = Object.keys(PLANS) as PlanId[];

/** Localized audit-action labels — machine codes never render raw in the
    staff feed; unknown future codes degrade to the code itself (dir=ltr). */
function auditActionLabel(action: string, t: (k: string) => string): string {
  const map: Record<string, string> = {
    SET_PLAN: t("pl.auditSetPlan"),
    SUSPEND: t("pl.auditSuspend"),
    UNSUSPEND: t("pl.auditUnsuspend"),
  };
  return map[action] ?? action;
}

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
          toast.success(t("pl.planSet", { name: tn.name, plan: planName(v.plan) }));
        }
      }
    },
    onError: (err) =>
      toast.error(t("pl.actionFailed"), { description: errorMessage(err) }),
  });

  const k = overview.data?.kpis;
  const tenants = overview.data?.tenants ?? [];
  const planName = (p: string) => {
    const def = planOf(p);
    return lang === "ar" ? def.nameAr : def.nameEn;
  };

  // DataTable owns search (global filter), sorting, column hiding, skeleton
  // and empty states — the hand-rolled 8-column table is retired.
  const tenantColumns = useMemo<ColumnDef<PlatformTenant, unknown>[]>(
    () => [
      {
        // Accessor includes the slug so the global search still matches it.
        accessorFn: (tn) => `${tn.name} ${tn.slug}`,
        id: "tenant",
        meta: { label: t("pl.tenant") },
        header: () => t("pl.tenant"),
        cell: ({ row }) => {
          const tn = row.original;
          return (
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-medium" dir="auto">{tn.name}</span>
                {tn.isDemo ? (
                  <Badge variant="secondary" className="px-1.5 py-0 text-3xs">{t("pl.demoTag")}</Badge>
                ) : null}
              </div>
              <div dir="ltr" className="truncate text-start text-xs text-muted-foreground">{tn.slug}</div>
            </div>
          );
        },
      },
      {
        accessorKey: "plan",
        id: "plan",
        meta: { label: t("pl.plan") },
        header: () => t("pl.plan"),
        enableSorting: false,
        cell: ({ row }) => {
          const tn = row.original;
          const rowPending = orgAction.isPending && orgAction.variables?.orgId === tn.id;
          return (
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
          );
        },
      },
      {
        accessorKey: "members",
        id: "members",
        meta: { label: t("pl.members"), th: "hidden md:table-cell tabular-nums", td: "hidden md:table-cell tabular-nums" },
        header: () => t("pl.members"),
        cell: ({ getValue }) => fmtNumber(Number(getValue()), lang),
      },
      {
        accessorKey: "agents",
        id: "agents",
        meta: { label: t("pl.agentsCol"), th: "hidden md:table-cell tabular-nums", td: "hidden md:table-cell tabular-nums" },
        header: () => t("pl.agentsCol"),
        cell: ({ getValue }) => fmtNumber(Number(getValue()), lang),
      },
      {
        accessorKey: "messages30d",
        id: "messages",
        meta: { label: t("pl.msgs30"), th: "hidden lg:table-cell tabular-nums", td: "hidden lg:table-cell tabular-nums" },
        header: () => t("pl.msgs30"),
        cell: ({ getValue }) => fmtNumber(Number(getValue()), lang),
      },
      {
        accessorKey: "createdAt",
        id: "created",
        meta: { label: t("pl.created"), th: "hidden lg:table-cell", td: "hidden lg:table-cell whitespace-nowrap text-muted-foreground" },
        header: () => t("pl.created"),
        cell: ({ getValue }) => fmtDate(String(getValue()), lang),
      },
      {
        id: "status",
        meta: { label: t("pl.status") },
        header: () => t("pl.status"),
        enableSorting: false,
        cell: ({ row }) => {
          const status = tenantStatus(row.original);
          return status === "suspended" ? (
            <Badge variant="destructive">{t("pl.suspended")}</Badge>
          ) : status === "trial" ? (
            <Badge variant="warning">{t("pl.trial")}</Badge>
          ) : (
            <Badge variant="success">{t("pl.active")}</Badge>
          );
        },
      },
      {
        id: "__actions",
        meta: { th: "text-end" },
        header: () => null,
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => {
          const tn = row.original;
          const rowPending = orgAction.isPending && orgAction.variables?.orgId === tn.id;
          return (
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
                    {/* span carries the affordance — a disabled button
                        swallows pointer events; tabIndex + aria-label
                        keep the demo-protection reason keyboard/SR
                        reachable (title alone is not). */}
                    <span
                      title={tn.isDemo ? t("pl.demoProtected") : undefined}
                      className="inline-flex"
                      tabIndex={tn.isDemo ? 0 : undefined}
                      aria-label={tn.isDemo ? t("pl.demoProtected") : undefined}
                    >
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
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- orgAction is a stable mutation object
    [t, lang, orgAction.isPending, orgAction.variables],
  );

  return (
    <div className="flex flex-col gap-6" data-view="platform">
      <PageHeader title={t("pl.title")} subtitle={t("pl.subtitle")} />

      {overview.isError ? (
        // DS-03 rule: query-level failure renders the shared ErrRetry
        // (7th ad-hoc shape retired).
        <ErrRetry onRetry={() => void overview.refetch()} errorMessage={errorMessage(overview.error)} />
      ) : (
        <>
          {/* KPI row — suspended + trialing merge into one "at-risk" card so
              the grid lands as a clean 2×3 on sm / 3×2 on xl (was a ragged
              4+3); the hint carries both raw counts. */}
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard label={t("pl.kpiOrgs")} value={fmtNumber(k?.orgs ?? 0, lang)} icon={Building2} loading={overview.isPending} />
            <StatCard label={t("pl.kpiUsers")} value={fmtNumber(k?.users ?? 0, lang)} icon={Users} loading={overview.isPending} />
            <StatCard label={t("pl.kpiAgents")} value={fmtNumber(k?.agents ?? 0, lang)} icon={Bot} loading={overview.isPending} />
            <StatCard label={t("pl.kpiConversations")} value={fmtNumber(k?.conversations30d ?? 0, lang)} icon={MessagesSquare} loading={overview.isPending} />
            <StatCard label={t("pl.kpiMessages")} value={fmtNumber(k?.messages30d ?? 0, lang)} icon={MessageSquare} loading={overview.isPending} />
            <StatCard
              label={t("pl.kpiAtRisk")}
              value={fmtNumber((k?.suspended ?? 0) + (k?.trialing ?? 0), lang)}
              hint={`${t("pl.kpiSuspended")} ${fmtNumber(k?.suspended ?? 0, lang)} · ${t("pl.kpiTrialing")} ${fmtNumber(k?.trialing ?? 0, lang)}`}
              icon={ShieldAlert}
              loading={overview.isPending}
            />
          </div>

          {/* Tenants — the shared DataTable owns search, sorting, column
              visibility, skeleton/error/empty rows and responsive columns;
              the hand-rolled 8-column table is retired. */}
          <SectionCard title={t("pl.tenants")} contentClassName="p-0">
            <DataTable
              className="p-4"
              columns={tenantColumns}
              data={tenants}
              loading={overview.isPending}
              emptyTitle={t("pl.tenantsEmpty")}
              emptyIcon={Building2}
              searchPlaceholder={t("pl.searchPh")}
              initialSorting={[{ id: "created", desc: true }]}
              pageSize={10}
              caption={t("pl.tenants")}
            />
          </SectionCard>

          <SectionCard title={t("pl.audit")}>
            {overview.isPending ? (
              <div className="flex flex-col gap-3 py-1" aria-hidden>
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-8 w-full" />
                ))}
              </div>
            ) : !overview.data.recentAudit.length ? (
              <EmptyState compact title={t("pl.auditEmpty")} />
            ) : (
              /* Kit Table primitives (ISSUE-101 B1 follow-up): the audit feed
                  was a bare <ul> — the Table kit gives it a real header row,
                  sticky scroll and consistent column rhythm like the other
                  platform tables. Emails/badges pin dir=ltr; relative time
                  carries the full datetime as its title. */
              <div className="scroll-slim max-h-96 overflow-y-auto">
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card">
                    <TableRow>
                      <TableHead>{t("pl.colAction")}</TableHead>
                      <TableHead>{t("pl.colOrg")}</TableHead>
                      <TableHead className="hidden md:table-cell">{t("pl.colActor")}</TableHead>
                      <TableHead className="text-end">{t("pl.colTime")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {overview.data.recentAudit.map((row) => {
                      const actor = row.actorRef
                        ? row.actorRef === user?.email
                          ? t("pl.you")
                          : row.actorRef
                        : null;
                      return (
                        <TableRow key={row.id}>
                          <TableCell>
                            {/* Human-readable action label; unknown codes keep
                                the raw LTR badge rather than breaking. */}
                            <Badge variant="outline" dir="ltr" className="font-medium">
                              {auditActionLabel(row.action, t)}
                            </Badge>
                          </TableCell>
                          <TableCell className="max-w-40 truncate text-sm" dir="auto">
                            {row.orgName ?? "—"}
                          </TableCell>
                          <TableCell className="hidden max-w-44 truncate text-xs text-muted-foreground md:table-cell" dir="auto">
                            {actor ?? "—"}
                          </TableCell>
                          <TableCell
                            className="whitespace-nowrap text-end text-xs tabular-nums text-muted-foreground"
                            title={fmtDateTime(row.createdAt, lang)}
                          >
                            {fmtRelative(row.createdAt, lang)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </SectionCard>
        </>
      )}
    </div>
  );
}
