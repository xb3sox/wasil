"use client";
/* ─────────────────────────── Audit log ─────────────────────────── */

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import type { AuditDTO } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { can, useApp } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { fmtDateTime } from "@/lib/format";
import { EmptyState, FilterChips, SectionCard, ErrRetry } from "@/components/shared/ui-bits";
import { DataTable } from "@/components/shared/data-table";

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

  // Audit columns — shared DataTable contract (ISSUE-101 B3b). The action
  // chips ride the DataTable toolbar; actor/ref stay LTR-pinned emails/ids.
  const auditColumns = useMemo<ColumnDef<AuditDTO, unknown>[]>(
    () => [
      {
        accessorKey: "action",
        id: "event",
        meta: { label: t("st.colEvent") },
        header: () => t("st.colEvent"),
        cell: ({ row }) => (
          <span className="text-sm font-medium">{auditLabel(row.original.action, t)}</span>
        ),
      },
      {
        accessorKey: "actorRef",
        id: "actor",
        meta: { label: t("st.colActor") },
        header: () => t("st.colActor"),
        cell: ({ row }) => (
          // actorRef is an email — pin LTR so Arabic local parts don't scramble
          <span className="block max-w-40 truncate text-sm text-muted-foreground" title={row.original.actorRef || undefined} dir="auto">
            {row.original.actorRef ? <span dir="ltr">{row.original.actorRef}</span> : t("st.actorSystem")}
          </span>
        ),
      },
      {
        accessorKey: "resourceRef",
        id: "ref",
        meta: { label: t("st.colRef") },
        header: () => t("st.colRef"),
        cell: ({ row }) => (
          <span
            dir="ltr"
            className="block max-w-44 truncate text-xs tabular-nums text-muted-foreground"
            title={row.original.resourceRef || undefined}
          >
            {row.original.resourceRef ? truncate(row.original.resourceRef) : "—"}
          </span>
        ),
      },
      {
        accessorKey: "occurredAt",
        id: "time",
        meta: { label: t("st.colTime"), th: "text-end", td: "whitespace-nowrap text-end text-xs tabular-nums text-muted-foreground" },
        header: () => t("st.colTime"),
        cell: ({ getValue }) => fmtDateTime(String(getValue()), lang),
      },
    ],
    [t, lang],
  );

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
      {auditQ.isError ? (
        // DS-03 rule: query-level failure renders the shared ErrRetry.
        <div className="p-4">
          <ErrRetry onRetry={() => auditQ.refetch()} errorMessage={errorMessage(auditQ.error)} />
        </div>
      ) : !auditQ.isLoading && !auditQ.data?.length ? (
        <div className="p-4">
          <EmptyState compact title={t("st.emptyAudit")} />
        </div>
      ) : (
        <DataTable
          className="p-4"
          columns={auditColumns}
          data={rows}
          loading={auditQ.isLoading}
          emptyTitle={t("st.emptyAudit")}
          toolbar={
            <FilterChips
              value={actionF}
              onValueChange={setActionF}
              options={[
                { value: "ALL", label: t("common.all") },
                ...actions.map((a) => ({ value: a, label: auditLabel(a, t) })),
              ]}
              label={t("st.colEvent")}
            />
          }
          pageSize={0}
          stickyHeader
          bodyClassName="max-h-96 overflow-y-auto"
          caption={t("st.tabAudit")}
          footerNote={
            /* Cap disclosure — the API serves the latest 100 events only. */
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">{t("settingsfix.auditCap")}</p>
          }
        />
      )}
    </SectionCard>
  );
}
