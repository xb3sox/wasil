"use client";
// SourcePreviewSheet — extracted from source-manager.tsx (ISSUE-087 mechanical
// split); the previewQ useQuery moved inside with it (same cache key, same
// staleTime: 0 — every open refetches).
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { pluralAr, useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { StatusBadge } from "@/components/shared/ui-bits";
import { CircleAlert, RotateCcw } from "lucide-react";

/** Knowledge-source chunk preview sheet — RTL contract: side flips for Arabic. */
export function SourcePreviewSheet({ previewId, onClose }: { previewId: string | null; onClose: () => void }) {
  const { t, lang } = useI18n();
  const previewQ = useQuery({
    queryKey: ["knowledge-detail", previewId],
    queryFn: () => api.knowledge.get(previewId as string),
    enabled: !!previewId,
    staleTime: 0,
  });

  return (
    <Sheet open={!!previewId} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side={lang === "ar" ? "left" : "right"} className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="border-b px-4 py-3">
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
            <div className="flex flex-col items-center gap-2 py-6">
              <p className="flex items-center gap-1.5 text-sm text-destructive">
                <CircleAlert className="size-4" aria-hidden />
                {t("common.error")}
              </p>
              <Button variant="outline" size="sm" onClick={() => void previewQ.refetch()}>
                <RotateCcw className="size-3.5" aria-hidden />
                {t("common.retry")}
              </Button>
            </div>
          ) : (previewQ.data?.chunks ?? []).length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{t("agents.smNoChunks")}</p>
          ) : (
            (previewQ.data?.chunks ?? []).map((c) => (
              <div key={c.id} className="rounded-lg border bg-background p-3">
                <div className="mb-1 text-3xs font-semibold text-primary">#{c.idx + 1}</div>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{c.content}</p>
              </div>
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
