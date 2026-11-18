"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import * as z from "zod";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import { Label } from "@workspace/ui-web/label";
import { Skeleton } from "@workspace/ui-web/skeleton";
import { Textarea } from "@workspace/ui-web/textarea";
import { toast } from "@workspace/ui-web/toast";

import { pathsConfig } from "~/config/paths";
import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

const agentRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  currentReleaseId: z.string().nullable(),
  createdAt: z.string(),
});

const agentsListSchema = z.object({
  agents: z.array(agentRecordSchema),
});

const apiErrorSchema = z.object({
  message: z.string().optional(),
});

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function AgentsView() {
  const { t } = useTranslation("dashboard");
  const { activeOrganization } = useActiveOrganization();
  const queryClient = useQueryClient();
  const orgId = activeOrganization?.id ?? "";
  const orgSlug = activeOrganization?.slug ?? "";

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [systemPrompt, setSystemPrompt] = useState(
    "You are a helpful customer support assistant. Answer strictly from verified sources.",
  );

  const agentsQuery = useQuery({
    queryKey: ["agents", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/agents`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`Failed to load agents (${res.status})`);
      return agentsListSchema.parse(await res.json());
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/agents`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: (slug.trim() || toSlug(name)).toLowerCase(),
          systemPrompt: systemPrompt.trim(),
        }),
      });
      if (!res.ok) {
        const parsedErr = apiErrorSchema.safeParse(
          await res.json().catch(() => null),
        );
        throw new Error(
          parsedErr.success && parsedErr.data.message
            ? parsedErr.data.message
            : `Create failed (${res.status})`,
        );
      }
      return res.json();
    },
    onSuccess: async () => {
      toast.add({ title: t("agents.agentCreated"), type: "success" });
      setName("");
      setSlug("");
      await queryClient.invalidateQueries({ queryKey: ["agents", orgId] });
    },
    onError: (error: Error) => {
      toast.add({ title: error.message, type: "error" });
    },
  });

  if (!orgId || agentsQuery.isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (agentsQuery.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("agents.loadError")}</CardTitle>
          <CardDescription>
            {agentsQuery.error instanceof Error
              ? agentsQuery.error.message
              : "Error"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={() => void agentsQuery.refetch()}>
            {t("agents.retry")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const agents = agentsQuery.data?.agents ?? [];

  return (
    <div className="flex w-full flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("agents.createTitle")}</CardTitle>
          <CardDescription>
            {t("agents.createDescription", {
              name: activeOrganization?.name ?? "",
            })}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-4 md:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              createMutation.mutate();
            }}
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="agent-name">{t("agents.nameLabel")}</Label>
              <Input
                id="agent-name"
                placeholder="Support Guide"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!slug) setSlug(toSlug(e.target.value));
                }}
                required
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="agent-slug">{t("agents.slugLabel")}</Label>
              <Input
                id="agent-slug"
                placeholder="support-guide"
                value={slug}
                onChange={(e) => setSlug(toSlug(e.target.value))}
                required
              />
            </div>
            <div className="flex flex-col gap-2 md:col-span-2">
              <Label htmlFor="agent-prompt">{t("agents.promptLabel")}</Label>
              <Textarea
                id="agent-prompt"
                rows={3}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
              />
            </div>
            <div className="md:col-span-2">
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending
                  ? t("agents.creating")
                  : t("agents.createCta")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {agents.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("agents.emptyTitle")}</CardTitle>
            <CardDescription>{t("agents.emptyDescription")}</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {agents.map((item) => (
            <Card key={item.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Icons.Brain className="size-4" />
                    {item.name}
                  </CardTitle>
                  <CardDescription>{item.slug}</CardDescription>
                </div>
                <Badge
                  variant={item.status === "active" ? "default" : "secondary"}
                >
                  {item.status}
                </Badge>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  nativeButton={false}
                  render={
                    <Link
                      href={pathsConfig.dashboard
                        .organization(orgSlug)
                        .agents.knowledge(item.id)}
                    />
                  }
                >
                  {t("agents.knowledge")}
                </Button>
                <Button
                  size="sm"
                  nativeButton={false}
                  render={
                    <Link
                      href={pathsConfig.dashboard
                        .organization(orgSlug)
                        .agents.playground(item.id)}
                    />
                  }
                >
                  {t("agents.playground")}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
