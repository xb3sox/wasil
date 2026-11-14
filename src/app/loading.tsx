import { cookies } from "next/headers";
import { BrandMark } from "@/components/shared/brand-mark";

// Route-level fallback while the (dynamic, cookie-reading) page streams in —
// mirrors the AppGate FullScreenLoader so first paint feels continuous and
// shows the SAME Wasil mark, not a generic icon chip (ISSUE-051: the Sparkles
// chip here was the one logo surface that had drifted back off-brand).
export default async function Loading() {
  // F-18: announce loading to assistive tech via role="status" + sr-only text;
  // language follows the same wasil_lang cookie that not-found.tsx reads (AR default).
  const saved = (await cookies()).get("wasil_lang")?.value;
  const srLabel = saved === "en" ? "Loading…" : "جارٍ التحميل…";
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-background">
      {/* Single motion signal (WAVE-F): the brand mark is static; the thin
          hairline track pulses once — the old pulse-mark + spinner pair read
          as two competing indicators. The pulse doubles as the indeterminate
          progress cue on a track that reads as a progress bar. Reduced motion
          users get a calm static bar (globals blanket disables animate-pulse). */}
      <BrandMark size={48} rounded="rounded-2xl" />
      <div role="status" className="flex flex-col items-center gap-3">
        <span className="sr-only">{srLabel}</span>
        <div className="h-1 w-40 animate-pulse overflow-hidden rounded-full bg-muted">
          <div className="h-full w-1/3 rounded-full bg-primary" />
        </div>
      </div>
    </div>
  );
}
