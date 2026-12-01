"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import * as z from "zod";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import { Card } from "@workspace/ui-web/card";
import { Input } from "@workspace/ui-web/input";
import { Skeleton } from "@workspace/ui-web/skeleton";
import { toast } from "@workspace/ui-web/toast";

import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

const analyticsResponseSchema = z.object({
  analytics: z.object({
    totalConversations: z.number(),
    resolvedConversations: z.number(),
    escalatedConversations: z.number(),
    resolutionRate: z.number().nullable(),
    escalationRate: z.number(),
    totalAgentMessages: z.number(),
    refusalCount: z.number(),
    avgLatencyMs: z.number(),
    p95LatencyMs: z.number(),
    totalPromptTokens: z.number(),
    totalCompletionTokens: z.number(),
    totalEstimatedCostUsd: z.number(),
    totalLeads: z.number(),
    feedback: z.object({
      thumbsUp: z.number(),
      thumbsDown: z.number(),
      satisfactionRate: z.number().nullable(),
    }),
    openInquiries: z.number(),
  }),
});

const inquiriesResponseSchema = z.object({
  inquiries: z.array(
    z.object({
      id: z.string(),
      sampleQuestion: z.string(),
      occurrenceCount: z.number(),
      status: z.string(),
      lastSeenAt: z.string(),
    }),
  ),
});

export function AgentOperationalPanel({ agentId }: { agentId: string }) {
  const { t } = useTranslation("dashboard");
  const { activeOrganization } = useActiveOrganization();
  const queryClient = useQueryClient();
  const orgId = activeOrganization?.id ?? "";
  const [answersById, setAnswersById] = useState<Record<string, string>>({});

  const analyticsQuery = useQuery({
    queryKey: ["agent-analytics", orgId, agentId],
    enabled: !!orgId && !!agentId,
    queryFn: async () => {
      const res = await fetch(
        `/api/organizations/${orgId}/agents/${agentId}/analytics`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error(`Failed to load analytics (${res.status})`);
      return analyticsResponseSchema.parse(await res.json());
    },
  });

  const inquiriesQuery = useQuery({
    queryKey: ["agent-inquiries", orgId, agentId, "open"],
    enabled: !!orgId && !!agentId,
    queryFn: async () => {
      const res = await fetch(
        `/api/organizations/${orgId}/agents/${agentId}/inquiries?status=open`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error(`Failed to load inquiries (${res.status})`);
      return inquiriesResponseSchema.parse(await res.json());
    },
  });

  const resolveInquiryMutation = useMutation({
    mutationFn: async (input: { inquiryId: string; answer: string }) => {
      const res = await fetch(
        `/api/organizations/${orgId}/agents/${agentId}/inquiries/${input.inquiryId}/resolve-qa`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ answer: input.answer }),
        },
      );
      if (!res.ok) {
        throw new Error(`Failed to resolve inquiry (${res.status})`);
      }
      return res.json();
    },
    onSuccess: async (_data, vars) => {
      toast.add({ title: t("agents.inquiryResolved"), type: "success" });
      setAnswersById((prev) => {
        const next = { ...prev };
        delete next[vars.inquiryId];
        return next;
      });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["agent-inquiries", orgId, agentId, "open"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["agent-analytics", orgId, agentId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["sources", orgId, agentId],
        }),
      ]);
    },
    onError: () => {
      toast.add({ title: t("agents.inquiryResolveError"), type: "error" });
    },
  });

  const metrics = analyticsQuery.data?.analytics;
  const openInquiries = inquiriesQuery.data?.inquiries ?? [];
  const noData = t("home.metrics.noData");

  return (
    <Card className="space-y-5 p-4 sm:p-5">
      <div className="space-y-3">
        <h2 className="font-semibold">{t("agents.analyticsTitle")}</h2>
        {analyticsQuery.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : analyticsQuery.isError ? (
          <div className="border-destructive/30 flex items-center justify-between gap-3 rounded-lg border p-3">
            <p className="text-destructive text-sm">
              {t("agents.analyticsError")}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => analyticsQuery.refetch()}
            >
              {t("agents.retry")}
            </Button>
          </div>
        ) : metrics ? (
          <dl className="bg-border grid grid-cols-2 gap-px overflow-hidden rounded-lg border sm:grid-cols-4">
            <div className="bg-card p-3">
              <dt className="text-muted-foreground text-xs">
                {t("agents.resolutionRate")}
              </dt>
              <dd className="text-sm font-semibold tabular-nums">
                {metrics.resolutionRate !== null
                  ? `${Math.round(metrics.resolutionRate * 100)}%`
                  : noData}
              </dd>
            </div>
            <div className="bg-card p-3">
              <dt className="text-muted-foreground text-xs">
                {t("agents.avgLatency")} / {t("agents.p95Latency")}
              </dt>
              <dd className="text-sm font-semibold tabular-nums">
                {metrics.avgLatencyMs || metrics.p95LatencyMs ? (
                  <bdi>{`${metrics.avgLatencyMs}ms / ${metrics.p95LatencyMs}ms`}</bdi>
                ) : (
                  noData
                )}
              </dd>
            </div>
            <div className="bg-card p-3">
              <dt className="text-muted-foreground text-xs">
                {t("agents.totalCost")}
              </dt>
              <dd className="text-sm font-semibold tabular-nums">
                {metrics.totalAgentMessages ? (
                  <bdi>${metrics.totalEstimatedCostUsd.toFixed(4)}</bdi>
                ) : (
                  noData
                )}
              </dd>
            </div>
            <div className="bg-card p-3">
              <dt className="text-muted-foreground text-xs">
                {t("agents.totalLeads")} / {t("agents.openInquiries")}
              </dt>
              <dd className="text-sm font-semibold tabular-nums">
                {metrics.totalConversations ||
                metrics.totalLeads ||
                metrics.openInquiries ? (
                  <bdi>
                    {metrics.totalLeads} / {metrics.openInquiries}
                  </bdi>
                ) : (
                  noData
                )}
              </dd>
            </div>
          </dl>
        ) : null}
      </div>

      <div className="space-y-3">
        <h2 className="font-semibold">{t("agents.inquiriesTitle")}</h2>
        {inquiriesQuery.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : inquiriesQuery.isError ? (
          <div className="border-destructive/30 flex items-center justify-between gap-3 rounded-lg border p-3">
            <p className="text-destructive text-sm">
              {t("agents.inquiriesError")}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => inquiriesQuery.refetch()}
            >
              {t("agents.retry")}
            </Button>
          </div>
        ) : openInquiries.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {t("agents.inquiriesEmpty")}
          </p>
        ) : (
          <div className="space-y-3">
            {openInquiries.map((inq) => {
              const draftAnswer = answersById[inq.id] ?? "";
              const isRowPending =
                resolveInquiryMutation.isPending &&
                resolveInquiryMutation.variables?.inquiryId === inq.id;
              return (
                <div
                  key={inq.id}
                  className="flex flex-col gap-2 rounded-lg border p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">
                      {inq.sampleQuestion}
                    </span>
                    <Badge variant="secondary">{`${inq.occurrenceCount}x`}</Badge>
                  </div>
                  <form
                    className="flex gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const trimmed = draftAnswer.trim();
                      if (!trimmed || isRowPending) return;
                      resolveInquiryMutation.mutate({
                        inquiryId: inq.id,
                        answer: trimmed,
                      });
                    }}
                  >
                    <Input
                      value={draftAnswer}
                      aria-label={inq.sampleQuestion}
                      placeholder={t("agents.answerPlaceholder")}
                      onChange={(event) => {
                        const value = event.target.value;
                        setAnswersById((prev) => ({
                          ...prev,
                          [inq.id]: value,
                        }));
                      }}
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!draftAnswer.trim() || isRowPending}
                    >
                      {t("agents.resolveToQa")}
                    </Button>
                  </form>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}
