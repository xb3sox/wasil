"use client";
// SourcePreviewSheet — extracted from source-manager.tsx (ISSUE-087 mechanical
// split); the previewQ useQuery moved inside with it (same cache key, same
// staleTime: 0 — every open refetches).
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { pluralAr, useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { EmptyState, ErrRetry, StatusBadge } from "@/components/shared/ui-bits";
import { BookOpen, Copy } from "lucide-react";

/** Knowledge-source chunk preview sheet — RTL contract: side flips for Arabic. */
export function SourcePreviewSheet({ previewId, onClose }: { previewId: string | null; onClose: () => void }) {
  const { t, lang } = useI18n();
  const previewQ = useQuery({
    queryKey: ["knowledge-detail", previewId],
    queryFn: () => api.knowledge.get(previewId as string),
    enabled: !!previewId,
    staleTime: 0,
  });

  const copyChunk = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      toast.success(t("common.copied"));
    } catch {
      toast.error(t("common.error"), { description: t("agents.clipboardFail") });
    }
  };

  const chunks = previewQ.data?.chunks ?? [];

  return (
    <Sheet open={!!previewId} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side={lang === "ar" ? "left" : "right"} className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="border-b px-4 py-3">
          {/* ISSUE-101 B4 — the detail sheet had no location context; a compact
              breadcrumb above the title row anchors it to Knowledge. The parent
              is deliberately a non-link (not BreadcrumbPage: that role claims
              aria-current="page" and would double the marker with the real
              current crumb below). */}
          <Breadcrumb aria-label={t("nav.knowledge")}>
            <BreadcrumbList className="text-xs">
              <BreadcrumbItem>
                <span className="text-muted-foreground">{t("nav.knowledge")}</span>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage dir="auto" className="max-w-56 truncate">
                  {previewQ.data?.title ?? t("agents.smPreviewTitle")}
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <SheetTitle className="truncate text-start">{previewQ.data?.title ?? t("agents.smPreviewTitle")}</SheetTitle>
          {previewQ.data ? (
            <div className="flex items-center gap-2 pt-1">
              <StatusBadge status={previewQ.data.status} />
              {typeof previewQ.data.charCount === "number" ? (
                <span className="text-xs text-muted-foreground">
                  {pluralAr(previewQ.data.charCount, {
                    one: t("agents.smChars", { count: fmtNumber(previewQ.data.charCount, lang) }),
                    few: t("agents.smCharsFew", { count: fmtNumber(previewQ.data.charCount, lang) }),
                    many: t("agents.smChars", { count: fmtNumber(previewQ.data.charCount, lang) }),
                  })}
                </span>
              ) : null}
            </div>
          ) : null}
        </SheetHeader>
        <div className="scroll-slim flex flex-1 flex-col gap-2 overflow-y-auto p-4">
          {previewQ.isLoading ? (
            [0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)
          ) : previewQ.isError ? (
            // DS-03 rule: the shared ErrRetry replaces the hand-rolled error block.
            <ErrRetry onRetry={() => void previewQ.refetch()} errorMessage={errorMessage(previewQ.error)} />
          ) : chunks.length === 0 ? (
            <EmptyState compact icon={BookOpen} title={t("agents.smNoChunks")} />
          ) : (
            chunks.map((c) => (
              <div key={c.id} className="rounded-lg border bg-background p-3">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-2xs font-semibold tabular-nums text-primary">#{fmtNumber(c.idx + 1, lang)}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11 text-muted-foreground hover:text-foreground sm:size-7"
                    onClick={() => void copyChunk(c.content)}
                    aria-label={`${t("agents.smCopyChunk")} ${fmtNumber(c.idx + 1, lang)}`}
                    title={t("agents.smCopyChunk")}
                  >
                    <Copy className="size-3.5" aria-hidden />
                  </Button>
                </div>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{c.content}</p>
              </div>
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
