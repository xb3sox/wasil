"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { toast } from "@workspace/ui-web/toast";

import { useActiveOrganization } from "~/modules/organization/hooks/use-active-organization";

const MAX_PDF_BYTES = 25 * 1024 * 1024;

const sourceRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  status: z.string(),
  totalChunks: z.number(),
  totalTokens: z.number(),
  createdAt: z.string(),
});

const sourcesListSchema = z.object({
  sources: z.array(sourceRecordSchema),
});

const uploadUrlResponseSchema = z.object({
  sourceId: z.string(),
  uploadUrl: z.string().url(),
});

const apiErrorSchema = z.object({
  message: z.string().optional(),
  errorMessage: z.string().optional(),
});

export function KnowledgeView({ agentId }: { agentId: string }) {
  const { t } = useTranslation("dashboard");
  const { activeOrganization } = useActiveOrganization();
  const queryClient = useQueryClient();
  const orgId = activeOrganization?.id ?? "";
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const sourcesQuery = useQuery({
    queryKey: ["sources", orgId, agentId],
    enabled: !!orgId && !!agentId,
    queryFn: async () => {
      const res = await fetch(
        `/api/organizations/${orgId}/agents/${agentId}/sources`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error(`Failed to load sources (${res.status})`);
      return sourcesListSchema.parse(await res.json());
    },
  });

  const reprocessMutation = useMutation({
    mutationFn: async (sourceId: string) => {
      const res = await fetch(
        `/api/organizations/${orgId}/agents/${agentId}/sources/${sourceId}/process`,
        {
          method: "POST",
          credentials: "include",
        },
      );
      if (!res.ok) {
        const err = apiErrorSchema.safeParse(
          await res.json().catch(() => null),
        );
        throw new Error(
          err.success
            ? (err.data.errorMessage ?? err.data.message ?? "Processing failed")
            : "Processing failed",
        );
      }
      return res.json();
    },
    onSuccess: async () => {
      toast.add({ title: t("agents.uploadReady"), type: "success" });
      await queryClient.invalidateQueries({
        queryKey: ["sources", orgId, agentId],
      });
    },
    onError: (error: Error) => {
      toast.add({ title: error.message, type: "error" });
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      if (file.size > MAX_PDF_BYTES) {
        throw new Error(t("agents.fileTooLarge"));
      }
      if (
        file.type &&
        file.type !== "application/pdf" &&
        !file.name.toLowerCase().endsWith(".pdf")
      ) {
        throw new Error(t("agents.invalidPdf"));
      }

      const initRes = await fetch(
        `/api/organizations/${orgId}/agents/${agentId}/sources/upload-url`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            filename: file.name,
            contentType: "application/pdf",
            sizeBytes: file.size,
          }),
        },
      );
      if (!initRes.ok) {
        const err = apiErrorSchema.safeParse(
          await initRes.json().catch(() => null),
        );
        throw new Error(
          err.success && err.data.message
            ? err.data.message
            : "Failed to initiate upload",
        );
      }

      const { sourceId, uploadUrl } = uploadUrlResponseSchema.parse(
        await initRes.json(),
      );

      const putRes = await fetch(uploadUrl, {
        method: "PUT",
        headers: {
          "content-type": "application/pdf",
          "content-length": String(file.size),
        },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`S3 upload failed (${putRes.status})`);
      }

      const procRes = await fetch(
        `/api/organizations/${orgId}/agents/${agentId}/sources/${sourceId}/process`,
        {
          method: "POST",
          credentials: "include",
        },
      );
      if (!procRes.ok) {
        const err = apiErrorSchema.safeParse(
          await procRes.json().catch(() => null),
        );
        throw new Error(
          err.success && err.data.errorMessage
            ? err.data.errorMessage
            : "PDF processing failed",
        );
      }
      return procRes.json();
    },
    onSuccess: async () => {
      toast.add({ title: t("agents.uploadReady"), type: "success" });
      setSelectedFile(null);
      await queryClient.invalidateQueries({
        queryKey: ["sources", orgId, agentId],
      });
    },
    onError: async (error: Error) => {
      toast.add({ title: error.message, type: "error" });
      await queryClient.invalidateQueries({
        queryKey: ["sources", orgId, agentId],
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (sourceId: string) => {
      const res = await fetch(
        `/api/organizations/${orgId}/agents/${agentId}/sources/${sourceId}`,
        { method: "DELETE", credentials: "include" },
      );
      if (!res.ok) throw new Error("Failed to delete source");
    },
    onSuccess: async () => {
      toast.add({ title: t("agents.sourceDeleted"), type: "success" });
      await queryClient.invalidateQueries({
        queryKey: ["sources", orgId, agentId],
      });
    },
    onError: (error: Error) => {
      toast.add({ title: error.message, type: "error" });
    },
  });

  if (!orgId || sourcesQuery.isLoading) {
    return <Skeleton className="h-48 w-full" />;
  }

  if (sourcesQuery.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("agents.knowledgeLoadError")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Button onClick={() => void sourcesQuery.refetch()}>
            {t("agents.retry")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const sources = sourcesQuery.data?.sources ?? [];

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("agents.uploadTitle")}</CardTitle>
          <CardDescription>{t("agents.uploadDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (!selectedFile) return;
              uploadMutation.mutate(selectedFile);
            }}
          >
            <div className="flex flex-1 flex-col gap-2">
              <Label htmlFor="pdf-upload">{t("agents.pdfLabel")}</Label>
              <Input
                id="pdf-upload"
                type="file"
                accept="application/pdf"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <Button
              type="submit"
              disabled={!selectedFile || uploadMutation.isPending}
            >
              {uploadMutation.isPending
                ? t("agents.indexing")
                : t("agents.uploadCta")}
            </Button>
          </form>
        </CardContent>
      </Card>

      {sources.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("agents.knowledgeEmptyTitle")}</CardTitle>
            <CardDescription>
              {t("agents.knowledgeEmptyDescription")}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {sources.map((src) => (
            <Card key={src.id}>
              <CardContent className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2 font-medium">
                    <span>{src.name}</span>
                    <Badge
                      variant={
                        src.status === "ready"
                          ? "default"
                          : src.status === "failed"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {src.status}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground text-xs">
                    {t("agents.chunkStats", {
                      chunks: src.totalChunks,
                      tokens: src.totalTokens,
                    })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {(src.status === "failed" || src.status === "pending") && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={reprocessMutation.isPending}
                      onClick={() => reprocessMutation.mutate(src.id)}
                    >
                      {t("agents.retryIndex")}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t("agents.deleteSourceLabel", {
                      name: src.name,
                    })}
                    disabled={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(src.id)}
                  >
                    <Icons.Trash className="size-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
