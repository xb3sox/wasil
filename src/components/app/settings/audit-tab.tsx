"use client";
/* ─────────────────────────── Audit log ─────────────────────────── */

import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtDateTime } from "@/lib/format";
import { EmptyState, SectionCard, ErrRetry } from "@/components/shared/ui-bits";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

function auditLabel(action: string, t: (k: string) => string): string {
  const label = t(`st.audit.${action}`);
  return label.startsWith("st.audit.") ? action : label;
}

function truncate(s: string, n = 28): string {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

export function AuditTab() {
  const { t, lang } = useI18n();
  const activeRole = useApp((s) => s.activeRole);
  const isAdmin = can(activeRole, "ADMIN");
  // The audit API is ADMIN-only — below ADMIN render a locked panel and keep
  // the query disabled instead of firing a request that always 403s.
  const auditQ = useQuery({ queryKey: ["audit"], queryFn: () => api.audit.list(100), enabled: isAdmin });

  if (!isAdmin) {
    return (
      <SectionCard title={t("st.tabAudit")}>
        <div className="flex items-center gap-2.5 rounded-lg border border-dashed bg-muted/40 p-4 text-sm text-muted-foreground">
          <Lock className="size-4 shrink-0" aria-hidden />
          <span>{t("settingsfix.auditLocked")}</span>
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard title={t("st.tabAudit")} contentClassName="p-0">
      {auditQ.isLoading ? (
        <div className="flex flex-col gap-3 p-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : auditQ.isError ? (
        // DS-03 rule: query-level failure renders the shared ErrRetry.
        <ErrRetry onRetry={() => auditQ.refetch()} errorMessage={errorMessage(auditQ.error)} />
      ) : !auditQ.data?.length ? (
        <EmptyState compact title={t("st.emptyAudit")} />
      ) : (
        <div className="scroll-slim max-h-96 overflow-y-auto">
          <Table>
            <TableHeader className="sticky top-0 bg-card">
              <TableRow>
                <TableHead>{t("st.colEvent")}</TableHead>
                <TableHead>{t("st.colActor")}</TableHead>
                <TableHead>{t("st.colRef")}</TableHead>
                <TableHead className="text-end">{t("st.colTime")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {auditQ.data.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="text-sm font-medium">{auditLabel(a.action, t)}</TableCell>
                  <TableCell className="max-w-40 truncate text-sm text-muted-foreground" title={a.actorRef || undefined}>
                    {/* actorRef is an email — pin LTR so Arabic local parts don't scramble */}
                    {a.actorRef ? <span dir="ltr">{a.actorRef}</span> : t("st.actorSystem")}
                  </TableCell>
                  <TableCell dir="ltr" className="max-w-44 truncate text-end text-xs tabular-nums text-muted-foreground">
                    {a.resourceRef ? truncate(a.resourceRef) : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-end text-xs tabular-nums text-muted-foreground">
                    {fmtDateTime(a.occurredAt, lang)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </SectionCard>
  );
}
