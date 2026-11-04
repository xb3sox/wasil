"use client";
// Billing — current plan with entitlement meters, plan grid (sandbox or live Stripe checkout), usage ledger, ZATCA note.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BadgeCheck, Check, Receipt, RefreshCw, ShieldAlert } from "lucide-react";
import type { PlanId } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { PLANS, planOf, type PlanDef } from "@/lib/plans";
import { fmtCost, fmtDateTime, fmtNumber, fmtSAR } from "@/lib/format";
import { EmptyState, PageHeader, SectionCard, UsageMeter } from "@/components/shared/ui-bits";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";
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
      <Button variant="outline" size="sm" className="h-9 px-2" onClick={onRetry}>
        <RefreshCw className="size-3" aria-hidden />
        {retryText}
      </Button>
    </div>
  );
}

export function BillingView() {
  const { t, lang } = useI18n();
  const { activeOrg, activeRole } = useApp();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [pendingPlan, setPendingPlan] = useState<PlanDef | null>(null);

  const summary = useQuery({ queryKey: ["usage-summary"], queryFn: () => api.usage.summary() });
  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api.billing.plans() });
  // Live billing is reported by the server (Stripe env configured) — the UI
  // drops the sandbox banner and swaps the confirm copy only on confirmation.
  const sandboxBilling = plans.isSuccess ? plans.data.sandbox : true;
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
      toast({ description: t("bl.subscribeToast", { name }) });
      setPendingPlan(null);
      qc.invalidateQueries();
    },
    onError: (err) => toast({ description: errorMessage(err), variant: "destructive" }),
  });

  // Stripe checkout return (?view=billing&stripe=success|cancel): toast the
  // outcome and clean the param (same replaceState pattern as app-root and
  // auth-panel) so refreshes and re-renders never re-toast.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const stripe = sp.get("stripe");
    if (!stripe) return;
    sp.delete("stripe");
    const qs = sp.toString();
    window.history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : ""));
    toast({ description: stripe === "success" ? t("bl.stripeSuccess") : t("bl.stripeCancel") });
    if (stripe !== "success") return;
    // The webhook may land moments after the redirect — refresh immediately
    // and once more shortly after so the org plan reflects the subscription.
    qc.invalidateQueries();
    const timer = setTimeout(() => void qc.invalidateQueries(), 2500);
    return () => clearTimeout(timer);
  }, [qc, t, toast]);

  const canManage = activeRole === "ADMIN" || activeRole === "OWNER";
  const currentPlan = activeOrg ? planOf(activeOrg.plan) : null;
  const priceOf = (p: PlanDef) => plans.data?.plans.find((x) => x.id === p.id)?.priceSAR ?? p.priceSAR;
  const featuresOf = (p: PlanDef) => (lang === "ar" ? p.featuresAr : p.featuresEn);
  const nameOf = (p: PlanDef) => (lang === "ar" ? p.nameAr : p.nameEn);

  return (
    <div className="space-y-6" data-view="billing">
      {/* Header */}
      <PageHeader title={t("bl.title")} subtitle={t("bl.subtitle")} />

      {/* Sandbox billing notice — only while billing is actually sandboxed */}
      {sandboxBilling ? (
        <Alert className="border-warning/40 bg-warning/10 text-warning">
          <ShieldAlert className="text-warning" />
          <AlertTitle>{t("bl.sandboxTitle")}</AlertTitle>
          <AlertDescription className="text-warning">{t("bl.sandboxDesc")}</AlertDescription>
        </Alert>
      ) : null}

      {/* Current plan */}
      <SectionCard title={t("bl.currentPlan")}>
        {summary.isLoading ? (
          <Skeleton className="h-28 w-full rounded-lg" />
        ) : summary.isError ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-destructive">
            <ShieldAlert className="size-4" aria-hidden />
            <span>{errorMessage(summary.error)}</span>
            <Button variant="outline" size="sm" onClick={() => void summary.refetch()}>
              <RefreshCw className="size-3.5" aria-hidden />
              {t("common.retry")}
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold">{currentPlan ? nameOf(currentPlan) : "—"}</h2>
                  <Badge variant="secondary" className="gap-1">
                    <BadgeCheck className="size-3" />
                    {t("bl.currentBadge")}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{t("bl.renews")}</p>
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
                p.popular && "border-primary shadow-sm",
                isCurrent && "ring-1 ring-primary/40",
              )}
              aria-label={nameOf(p)}
            >
              {p.popular ? (
                <Badge className="absolute -top-2.5 start-4">{t("bl.popular")}</Badge>
              ) : null}
              <h3 className="text-sm font-semibold">{nameOf(p)}</h3>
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
              <ul className="mt-4 flex-1 space-y-2">
                {featuresOf(p).map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm text-muted-foreground">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                    {f}
                  </li>
                ))}
              </ul>
              {isCurrent ? (
                <Button className="mt-4 w-full" variant="secondary" disabled>
                  {t("bl.currentBadge")}
                </Button>
              ) : canManage ? (
                <Button
                  className="mt-4 w-full"
                  variant={p.popular ? "default" : "outline"}
                  onClick={() => setPendingPlan(p)}
                >
                  {t("bl.activate")}
                </Button>
              ) : (
                // Gated like agents-view: disabled for non-admins with an
                // explanatory tooltip (billing changes are ADMIN/OWNER only).
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={0} className="mt-4 block w-full rounded-md">
                      <Button className="w-full" variant={p.popular ? "default" : "outline"} disabled>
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

        {/* Enterprise */}
        <section className="flex flex-col rounded-2xl border border-dashed bg-card p-6" aria-label={t("bl.enterpriseTitle")}>
          <h3 className="text-sm font-semibold">{t("bl.enterpriseTitle")}</h3>
          <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">{t("bl.enterpriseDesc")}</p>
          <Button className="mt-4 w-full" variant="outline" asChild>
            <a href="mailto:sales@wasil.ai">{t("bl.contactUs")}</a>
          </Button>
        </section>
      </div>

      {/* Usage ledger */}
      <SectionCard title={t("bl.ledger")} subtitle={t("bl.ledgerSub")} contentClassName="p-0">
        {records.isLoading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        ) : records.isError ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-destructive">
            <AlertTriangle className="size-4" />
            <span>{errorMessage(records.error)}</span>
            <Button variant="outline" size="sm" onClick={() => records.refetch()}>
              <RefreshCw className="size-3.5" />
              {t("common.retry")}
            </Button>
          </div>
        ) : !records.data?.length ? (
          <div className="p-4">
            <EmptyState icon={Receipt} title={t("bl.emptyLedger")} />
          </div>
        ) : (
          <>
            <div className="scroll-slim overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("bl.colDate")}</TableHead>
                    <TableHead>{t("bl.colOperation")}</TableHead>
                    <TableHead>{t("bl.colAgent")}</TableHead>
                    <TableHead className="text-end">{t("bl.colTokensIn")}</TableHead>
                    <TableHead className="text-end">{t("bl.colTokensOut")}</TableHead>
                    <TableHead className="text-end">{t("bl.colCost")}</TableHead>
                    <TableHead className="text-end">{t("bl.colBillable")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {records.data.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="whitespace-nowrap text-xs tabular-nums">{fmtDateTime(r.createdAt, lang)}</TableCell>
                      <TableCell className="text-xs">{opLabel(r.operation, t)}</TableCell>
                      <TableCell className="max-w-40 truncate text-xs" title={r.agentName || undefined}>{r.agentName || "—"}</TableCell>
                      <TableCell className="text-end text-xs tabular-nums">{fmtNumber(r.inputTokens, lang)}</TableCell>
                      <TableCell className="text-end text-xs tabular-nums">{fmtNumber(r.outputTokens, lang)}</TableCell>
                      <TableCell className="text-end text-xs tabular-nums">{fmtCost(r.providerCost, lang)}</TableCell>
                      <TableCell className="text-end text-xs tabular-nums">{fmtNumber(r.billableUnits, lang)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {/* The ledger request is capped server-side at 50 rows — say so, or
                users assume the table is the complete history. */}
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">{t("inboxfix.ledgerCap")}</p>
          </>
        )}
      </SectionCard>

      {/* ZATCA note */}
      <p className="text-xs text-muted-foreground">{t("bl.zatca")}</p>

      {/* Subscribe confirm */}
      <AlertDialog open={!!pendingPlan} onOpenChange={(open) => !open && setPendingPlan(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("bl.confirmTitle", { name: pendingPlan ? nameOf(pendingPlan) : "" })}</AlertDialogTitle>
            <AlertDialogDescription>
              {sandboxBilling ? t("bl.confirmDesc") : t("bl.confirmDescLive")}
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
              {subscribe.isPending ? t("common.loading") : t("common.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
