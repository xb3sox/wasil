import { Loader2, Sparkles } from "lucide-react";
import { cookies } from "next/headers";

// Route-level fallback while the (dynamic, cookie-reading) page streams in —
// mirrors the AppGate FullScreenLoader so first paint feels continuous.
export default async function Loading() {
  // F-18: announce loading to assistive tech via role="status" + sr-only text;
  // language follows the same wasil_lang cookie that not-found.tsx reads (AR default).
  const saved = (await cookies()).get("wasil_lang")?.value;
  const srLabel = saved === "en" ? "Loading…" : "جارٍ التحميل…";
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background">
      <span className="flex size-12 animate-pulse items-center justify-center rounded-2xl bg-primary text-primary-foreground">
        <Sparkles className="size-6" />
      </span>
      <div role="status" className="flex items-center justify-center">
        <span className="sr-only">{srLabel}</span>
        <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
      </div>
    </div>
  );
}
