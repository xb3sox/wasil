import { cookies } from "next/headers";
import { BrandMark } from "@/components/shared/brand-mark";

// Route-level fallback for /login — mirrors the root loading.tsx exactly
// (same single-signal design: static brand mark + one pulsing hairline track,
// WAVE-F) so navigating into the auth page never flashes a different loader.
export default async function LoginLoading() {
  // Language follows the same wasil_lang cookie the login page itself reads.
  const saved = (await cookies()).get("wasil_lang")?.value;
  const srLabel = saved === "en" ? "Loading…" : "جارٍ التحميل…";
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-background">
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
