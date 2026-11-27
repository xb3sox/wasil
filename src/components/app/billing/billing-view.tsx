"use client";
// Billing — current plan with entitlement meters, plan grid (sandbox or live Stripe checkout), usage ledger, ZATCA note.
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Check, Receipt, RefreshCw, ShieldAlert } from "lucide-react";
import type { PlanId, UsageRecordDTO } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { PLANS, planOf, type BillingMode, type PlanDef } from "@/lib/plans";
import { fmtCost, fmtDateTime, fmtNumber, fmtSAR, gregorianLocale } from "@/lib/format";
import { DataTable } from "@/components/shared/data-table";
import type { ColumnDef } from "@tanstack/react-table";
import { ErrRetry, PageHeader, SectionCard, Spinner, UsageMeter } from "@/components/shared/ui-bits";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const PLAN_ORDER: Exclude<PlanId, "ENTERPRISE">[] = ["TRIAL", "STARTER", "GROWTH", "BUSINESS"];

function opLabel(op: string, t: (k: string) => string): string {
  if (op === "CHAT") return t("bl.opChat");
  if (op === "EMBEDDING") return t("bl.opEmbedding");
  return op;
}

/** Same footprint as UsageMeter — swaps in cleanly while a meter's query loads. */
function MeterSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true">
      <div className="mb-1.5 text-xs font-medium text-muted-foreground">{label}</div>
      <Skeleton className="h-2 w-full rounded-full" />
    </div>
  );
}

function MeterError({ label, onRetry, retryText }: { label: string; onRetry: () => void; retryText: string }) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs text-destructive" role="alert">
      <span className="min-w-0 truncate font-medium">{label}</span>
      <Button variant="outline" size="sm" className="h-11 px-2 sm:h-9" onClick={onRetry}>
        <RefreshCw aria-hidden />
        {retryText}
      </Button>
    </div>
  );
}

export function BillingView() {
  const { t, lang } = useI18n();
  const activeOrg = useApp((s) => s.activeOrg);
  const activeRole = useApp((s) => s.activeRole);
  const qc = useQueryClient();
  const [pendingPlan, setPendingPlan] = useState<PlanDef | null>(null);

  const summary = useQuery({ queryKey: ["usage-summary"], queryFn: () => api.usage.summary() });
  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api.billing.plans() });
  // Billing truth (ISSUE-110 phase 3): the server reports the explicit
  // deployment mode — live | sandbox | unavailable. Default "sandbox" while
  // pending so live/unavailable orgs never flash a wrong banner during load
  // (the notices below only render once the query settles).
  const billingMode: BillingMode = plans.isSuccess ? plans.data.mode : "sandbox";
  const sandboxBilling = billingMode === "sandbox";
  // ISSUE-027: the active payments provider drives provider-specific copy
  // (e.g. the Stripe-named live confirm). Default sandbox while loading.
  const paymentsProvider = plans.isSuccess ? plans.data.provider : "sandbox";
  const billingUnavailable = billingMode === "unavailable";
  const agents = useQuery({ queryKey: ["agents"], queryFn: () => api.agents.list() });
  // Reuse the org-wide cache entry the knowledge view owns — a bare
  // ["knowledge"] key issued a second full GET just for a count.
  const knowledge = useQuery({ queryKey: ["knowledge", "all"], queryFn: () => api.knowledge.list() });
  const records = useQuery({ queryKey: ["usage-records"], queryFn: () => api.usage.records(50) });

  const subscribe = useMutation({
    mutationFn: (planId: PlanId) => api.billing.subscribe(planId),
    onSuccess: (res, planId) => {
      // Live Stripe flow: navigate to the hosted checkout (full page load —
      // Stripe requires leaving the app). Sandbox toasts are skipped; the
      // ?stripe=success|cancel return handler below takes over after redirect.
      if (res.url) {
        window.location.href = res.url;
        return;
      }
      const name = lang === "ar" ? planOf(planId).nameAr : planOf(planId).nameEn;
      toast.success(t("common.success"), { description: t("bl.subscribeToast", { name }) });
      setPendingPlan(null);
      qc.invalidateQueries();
    },
    onError: (err) => toast.error(t("common.error"), { description: errorMessage(err) }),
  });

  // Checkout return (?view=billing&stripe=success|cancel — legacy Stripe —
  // or ?view=billing&payments=success|cancel — provider-neutral, ISSUE-027):
  // toast the outcome and clean the param (same replaceState pattern as
  // app-root and auth-panel) so refreshes and re-renders never re-toast.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const outcome = sp.get("payments") ?? sp.get("stripe");
    if (!outcome) return;
    sp.delete("payments");
    sp.delete("stripe");
    const qs = sp.toString();
    window.history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : ""));
    toast.success(outcome === "success" ? t("common.success") : t("common.error"), { description: outcome === "success" ? t("bl.stripeSuccess") : t("bl.stripeCancel") });
    if (outcome !== "success") return;
    // The webhook may land moments after the redirect — refresh immediately
    // and once more shortly after so the org plan reflects the subscription.
    qc.invalidateQueries();
    const timer = setTimeout(() => void qc.invalidateQueries(), 2500);
    return () => clearTimeout(timer);
  }, [qc, t]);

  const canManage = activeRole === "ADMIN" || activeRole === "OWNER";
  const currentPlan = activeOrg ? planOf(activeOrg.plan) : null;
  const priceOf = (p: PlanDef) => plans.data?.plans.find((x) => x.id === p.id)?.priceSAR ?? p.priceSAR;
  const featuresOf = (p: PlanDef) => (lang === "ar" ? p.featuresAr : p.featuresEn);
  const nameOf = (p: PlanDef) => (lang === "ar" ? p.nameAr : p.nameEn);

  // Next renewal — the plan renews monthly at the month's start (Riyadh, per
  // the header copy); derive the concrete date from the org's plan activation
  // payload. Formatted in Riyadh tz so the day is stable across viewer TZs.
  const renewalLabel = useMemo(() => {
    if (!activeOrg?.planActivatedAt || !currentPlan || currentPlan.priceSAR <= 0) return null;
    try {
      const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Riyadh", year: "numeric", month: "numeric" }).formatToParts(new Date());
      const y = Number(parts.find((p) => p.type === "year")?.value);
      const m = Number(parts.find((p) => p.type === "month")?.value); // 1-based
      // gregorianLocale (NOT dateLocale): year+month+day is a FULL date and a
      // bare ar-SA tag would render it Hijri — ISSUE-119 fix.
      return new Intl.DateTimeFormat(gregorianLocale(lang), {
        timeZone: "Asia/Riyadh",
        year: "numeric",
        month: "long",
        day: "numeric",
      }).format(Date.UTC(y, m, 1));
    } catch {
      return null;
    }
  }, [activeOrg?.planActivatedAt, currentPlan, lang]);

  // Ledger columns — shared DataTable contract; token-in/out columns ride
  // meta classes so they only appear from lg up (same responsive hiding the
  // hand-rolled table had, now declarative).
  const ledgerColumns = useMemo<ColumnDef<UsageRecordDTO, unknown>[]>(
    () => [
      {
        accessorKey: "createdAt",
        header: t("bl.colDate"),
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs tabular-nums">{fmtDateTime(row.original.createdAt, lang)}</span>
        ),
        meta: { th: "whitespace-nowrap", label: t("bl.colDate") },
      },
      {
        accessorKey: "operation",
        header: t("bl.colOperation"),
        cell: ({ row }) => <span className="text-sm">{opLabel(row.original.operation, t)}</span>,
        meta: { label: t("bl.colOperation") },
      },
      {
        accessorKey: "agentName",
        header: t("bl.colAgent"),
        cell: ({ row }) => (
          <span className="max-w-40 truncate text-sm" title={row.original.agentName || undefined}>
            {row.original.agentName || "—"}
          </span>
        ),
        meta: { label: t("bl.colAgent") },
      },
      {
        accessorKey: "inputTokens",
        header: t("bl.colTokensIn"),
        cell: ({ row }) => <span className="text-xs tabular-nums">{fmtNumber(row.original.inputTokens, lang)}</span>,
        meta: { th: "hidden text-end lg:table-cell", td: "hidden text-end lg:table-cell", label: t("bl.colTokensIn") },
      },
      {
        accessorKey: "outputTokens",
        header: t("bl.colTokensOut"),
        cell: ({ row }) => <span className="text-xs tabular-nums">{fmtNumber(row.original.outputTokens, lang)}</span>,
        meta: { th: "hidden text-end lg:table-cell", td: "hidden text-end lg:table-cell", label: t("bl.colTokensOut") },
      },
      {
        accessorKey: "providerCost",
        header: t("bl.colCost"),
        cell: ({ row }) => <span className="text-xs tabular-nums">{fmtCost(row.original.providerCost, lang)}</span>,
        meta: { th: "text-end", td: "text-end", label: t("bl.colCost") },
      },
      {
        accessorKey: "billableUnits",
        header: t("bl.colBillable"),
        cell: ({ row }) => <span className="text-xs tabular-nums">{fmtNumber(row.original.billableUnits, lang)}</span>,
        meta: { th: "text-end", td: "text-end", label: t("bl.colBillable") },
      },
    ],
    [t, lang],
  );

  return (
    <div className="flex flex-col gap-6" data-view="billing">
      {/* Header */}
      <PageHeader title={t("bl.title")} subtitle={t("bl.subtitle")} />

      {/* Sandbox billing notice — only while billing is actually sandboxed;
          gated on the plans query SUCCEEDING (QA S2: `!isPending` alone let
          the banner show on query FAILURE, since the mode falls back to
          "sandbox" on error — a live/unavailable org with a flaky network
          flashed a wrong banner). Error rendering stays the plan grid with
          constant-price fallbacks. */}
      {plans.isSuccess && sandboxBilling ? (
        <Alert variant="warning">
          <ShieldAlert />
          <AlertTitle>{t("bl.sandboxTitle")}</AlertTitle>
          <AlertDescription>{t("bl.sandboxDesc")}</AlertDescription>
        </Alert>
      ) : null}

      {/* Unavailable billing notice (ISSUE-110 phase 3) — production without
          provider credentials: paid activation is impossible, no Stripe
          redirect is promised, and buyers are directed to sales. */}
      {billingUnavailable ? (
        <Alert variant="warning">
          <ShieldAlert />
          <AlertTitle>{t("bl.unavailableTitle")}</AlertTitle>
          <AlertDescription>
            {t("bl.unavailableDesc")}{" "}
            <a href="mailto:sales@wasil.ai" className="font-medium underline underline-offset-4">
              sales@wasil.ai
            </a>
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Current plan */}
      <SectionCard title={t("bl.currentPlan")}>
        {summary.isLoading ? (
          <Skeleton className="h-28 w-full rounded-lg" />
        ) : summary.isError ? (
          <ErrRetry onRetry={() => void summary.refetch()} />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold">{currentPlan ? nameOf(currentPlan) : "—"}</h2>
                  <Badge variant="secondary" className="gap-1">
                    <BadgeCheck className="size-3" aria-hidden />
                    {t("bl.currentBadge")}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{t("bl.renews")}</p>
                {renewalLabel ? (
                  <p className="mt-0.5 text-xs font-medium text-foreground/80 tabular-nums">
                    {t("bl.renewalDate", { date: renewalLabel })}
                  </p>
                ) : null}
              </div>
              <div className="text-end">
                {currentPlan && currentPlan.priceSAR > 0 ? (
                  <>
                    <span className="text-2xl font-bold tabular-nums">{fmtSAR(priceOf(currentPlan), lang)}</span>
                    <span className="text-xs text-muted-foreground"> / {t("bl.perMonth")}</span>
                  </>
                ) : (
                  <span className="text-2xl font-bold">{t("bl.freePlan")}</span>
                )}
              </div>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <UsageMeter
                label={t("bl.meterMessages")}
                used={summary.data?.usedMessages ?? 0}
                limit={summary.data?.limitMessages ?? 0}
                lang={lang}
              />
              {/* The agents/knowledge meters render 0/limit while loading and on
                  error — indistinguishable from "actually empty", which reads as
                  a wrong plan. Skeleton while loading, retry line on error. */}
              {agents.isLoading ? (
                <MeterSkeleton label={t("bl.meterAgents")} />
              ) : agents.isError ? (
                <MeterError label={t("bl.meterAgents")} onRetry={() => void agents.refetch()} retryText={t("common.retry")} />
              ) : (
                <UsageMeter label={t("bl.meterAgents")} used={agents.data?.length ?? 0} limit={currentPlan?.agents ?? 0} lang={lang} />
              )}
              {knowledge.isLoading ? (
                <MeterSkeleton label={t("bl.meterKnowledge")} />
              ) : knowledge.isError ? (
                <MeterError label={t("bl.meterKnowledge")} onRetry={() => void knowledge.refetch()} retryText={t("common.retry")} />
              ) : (
                <UsageMeter label={t("bl.meterKnowledge")} used={knowledge.data?.length ?? 0} limit={currentPlan?.knowledgeSources ?? 0} lang={lang} />
              )}
            </div>
          </>
        )}
      </SectionCard>

      {/* Plan grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {PLAN_ORDER.map((id) => {
          const p = PLANS[id];
          const isCurrent = activeOrg?.plan === id;
          const price = priceOf(p);
          return (
            <section
              key={id}
              className={cn(
                "relative flex flex-col rounded-2xl border bg-card p-6",
                // Flat-surface pass: the popular card mirrors the marketing
                // pricing language exactly (feature-ring + inline text
                // label) — the overlapping pill retired with P9 there.
                p.popular && "feature-ring",
                isCurrent && "ring-1 ring-primary/40",
              )}
              aria-label={nameOf(p)}
              aria-current={isCurrent ? "true" : undefined}
            >
              <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                {nameOf(p)}
                {p.popular ? (
                  <span className="text-xs font-bold text-primary">{t("bl.popular")}</span>
                ) : null}
              </h3>
              <div className="mt-2">
                {price > 0 ? (
                  <>
                    <span className="text-2xl font-bold tabular-nums">{fmtSAR(price, lang)}</span>
                    <span className="text-xs text-muted-foreground"> / {t("bl.perMonth")}</span>
                  </>
                ) : (
                  <span className="text-2xl font-bold">{t("bl.freePlan")}</span>
                )}
              </div>
              <ul className="mt-4 flex flex-1 flex-col gap-2">
                {featuresOf(p).map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm text-muted-foreground">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                    {f}
                  </li>
                ))}
              </ul>
              {/* QA S2 (c): plan-grid buttons were the kit's 32px default —
                  40px minimum on mobile for every plan action. */}
              {isCurrent ? (
                <Button className="mt-4 h-10 w-full" variant="secondary" disabled>
                  {t("bl.currentBadge")}
                </Button>
              ) : billingUnavailable && p.priceSAR > 0 ? (
                // Unavailable mode (ISSUE-110 phase 3): paid plans cannot be
                // activated without provider credentials — the button stays
                // disabled with an honest tooltip instead of a redirect that
                // can never happen. TRIAL stays activatable (free by design).
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={-1} className="mt-4 block w-full rounded-md">
                      <Button className="h-10 w-full" variant={p.popular ? "default" : "outline"} disabled>
                        {t("bl.activate")}
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{t("bl.unavailableTooltip")}</TooltipContent>
                </Tooltip>
              ) : canManage ? (
                <Button
                  className="mt-4 h-10 w-full"
                  variant={p.popular ? "default" : "outline"}
                  onClick={() => setPendingPlan(p)}
                  disabled={subscribe.isPending}
                >
                  {t("bl.activate")}
                </Button>
              ) : (
                // Gated like agents-view: disabled for non-admins with an
                // explanatory tooltip (billing changes are ADMIN/OWNER only).
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={-1} className="mt-4 block w-full rounded-md">
                      <Button className="h-10 w-full" variant={p.popular ? "default" : "outline"} disabled>
                        {t("bl.activate")}
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{t("agents.noPermission")}</TooltipContent>
                </Tooltip>
              )}
            </section>
          );
        })}

        {/* Enterprise — full-width band on xl so the 5-card grid completes;
            copy stays constrained inside the wide card. */}
        <section
          className="flex flex-col rounded-2xl border border-dashed bg-card p-6 xl:col-span-4"
          aria-label={t("bl.enterpriseTitle")}
        >
          <div className="max-w-md">
            <h3 className="text-sm font-semibold">{t("bl.enterpriseTitle")}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("bl.enterpriseDesc")}</p>
            <Button className="mt-4 h-10 w-full sm:w-auto" variant="outline" asChild>
              <a href="mailto:sales@wasil.ai">{t("bl.contactUs")}</a>
            </Button>
          </div>
        </section>
      </div>

      {/* Usage ledger — shared DataTable (sticky header, page-size 0: the
          server caps the payload at 50 rows, no client pagination). */}
      <SectionCard title={t("bl.ledger")} subtitle={t("bl.ledgerSub")} contentClassName="p-0">
        <DataTable
          columns={ledgerColumns}
          data={records.data ?? []}
          loading={records.isLoading}
          error={records.isError ? errorMessage(records.error) : null}
          onRetry={() => records.refetch()}
          emptyTitle={t("bl.emptyLedger")}
          emptyIcon={Receipt}
          pageSize={0}
          stickyHeader
          bodyClassName="max-h-96 overflow-y-auto"
          caption={t("bl.ledger")}
          footerNote={
            /* The ledger request is capped server-side at 50 rows — say so, or
                users assume the table is the complete history. */
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">{t("inboxfix.ledgerCap")}</p>
          }
        />
      </SectionCard>

      {/* ZATCA note */}
      <p className="text-xs text-muted-foreground">{t("bl.zatca")}</p>

      {/* Subscribe confirm */}
      <AlertDialog open={!!pendingPlan} onOpenChange={(open) => !open && setPendingPlan(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("bl.confirmTitle", { name: pendingPlan ? nameOf(pendingPlan) : "" })}</AlertDialogTitle>
            <AlertDialogDescription>
              {/* QA S2: unavailable mode must not reuse sandbox copy — TRIAL
                  activation is offered there (the API accepts TRIAL in every
                  mode), but paid activation is disabled and sales is the
                  route. Live keeps the Stripe copy; sandbox keeps the legacy
                  "nothing is charged" copy. */}
              {billingMode === "live"
                ? paymentsProvider === "stripe"
                  ? t("bl.confirmDescLive")
                  : t("bl.confirmDescLivePsp")
                : billingUnavailable
                  ? t("bl.confirmDescUnavailable")
                  : t("bl.confirmDesc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={subscribe.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (pendingPlan) subscribe.mutate(pendingPlan.id);
              }}
            >
              {subscribe.isPending ? <Spinner className="size-4" /> : null}
              {t("common.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
