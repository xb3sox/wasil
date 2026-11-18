"use client";
// Full-screen loading state, shared by the ["me"] gate (app-gate.tsx) and
// the next/dynamic loading fallback in app-root.tsx — one source of truth so
// a signed-in visitor's first paint is byte-identical before and after the
// ISSUE-109 A3-12 code split. Lives in its own tiny module (NOT in
// app-gate.tsx) because the dynamic fallback must stay inside the entry
// chunk; importing it from app-gate would drag the whole dashboard tree
// back into "/" first load.

import { useI18n } from "@/lib/i18n";
import { BrandMark } from "@/components/shared/brand-mark";
import { Spinner } from "@/components/ui/spinner";

export function FullScreenLoader({ label }: { label?: string }) {
  const { t } = useI18n(); // F-18: loading must be announced to assistive tech
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background">
      {/* Real platform logo (was a hand-rolled Sparkles chip — ISSUE-048). */}
      <span className="animate-pulse">
        <BrandMark size={48} rounded="rounded-2xl" />
      </span>
      {label ? (
        <p className="text-sm text-muted-foreground">{label}</p>
      ) : (
        <div role="status" className="flex items-center justify-center">
          <span className="sr-only">{t("common.loading")}</span>
          <Spinner className="text-muted-foreground" />
        </div>
      )}
    </div>
  );
}
