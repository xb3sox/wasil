"use client";
/* ─────────────────────────── Audit log ─────────────────────────── */

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtDateTime } from "@/lib/format";
import { EmptyState, FilterChips, SectionCard, ErrRetry } from "@/components/shared/ui-bits";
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

  // Client-side action filter (the API returns a flat list; a chip row filters
  // what's loaded without another request).
  const [actionF, setActionF] = useState<string>("ALL");
  const actions = useMemo(
    () => Array.from(new Set((auditQ.data ?? []).map((a) => a.action))),
    [auditQ.data],
  );
  const rows = useMemo(() => {
    const data = auditQ.data ?? [];
    return actionF === "ALL" ? data : data.filter((a) => a.action === actionF);
  }, [auditQ.data, actionF]);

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
        // Table-shaped skeleton — same columns as the data table.
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("st.colEvent")}</TableHead>
              <TableHead>{t("st.colActor")}</TableHead>
              <TableHead>{t("st.colRef")}</TableHead>
              <TableHead className="text-end">{t("st.colTime")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: 6 }).map((_, i) => (
              <TableRow key={i}>
                <TableCell><Skeleton className="h-3.5 w-28" /></TableCell>
                <TableCell><Skeleton className="h-3.5 w-36" /></TableCell>
                <TableCell><Skeleton className="h-3.5 w-24" /></TableCell>
                <TableCell><Skeleton className="h-3.5 w-20" /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : auditQ.isError ? (
        // DS-03 rule: query-level failure renders the shared ErrRetry.
        <ErrRetry onRetry={() => auditQ.refetch()} errorMessage={errorMessage(auditQ.error)} />
      ) : !auditQ.data?.length ? (
        <EmptyState compact title={t("st.emptyAudit")} />
      ) : (
        <>
          <div className="border-b px-4 py-3">
            <FilterChips
              value={actionF}
              onValueChange={setActionF}
              options={[
                { value: "ALL", label: t("common.all") },
                ...actions.map((a) => ({ value: a, label: auditLabel(a, t) })),
              ]}
              label={t("st.colEvent")}
            />
          </div>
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
                {rows.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="text-sm font-medium">{auditLabel(a.action, t)}</TableCell>
                    <TableCell className="max-w-40 truncate text-sm text-muted-foreground" title={a.actorRef || undefined}>
                      {/* actorRef is an email — pin LTR so Arabic local parts don't scramble */}
                      {a.actorRef ? <span dir="ltr">{a.actorRef}</span> : t("st.actorSystem")}
                    </TableCell>
                    <TableCell
                      dir="ltr"
                      className="max-w-44 truncate text-xs tabular-nums text-muted-foreground"
                      title={a.resourceRef || undefined}
                    >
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
          {/* Cap disclosure — the API serves the latest 100 events only. */}
          <p className="border-t px-4 py-2 text-xs text-muted-foreground">{t("settingsfix.auditCap")}</p>
        </>
      )}
    </SectionCard>
  );
}
