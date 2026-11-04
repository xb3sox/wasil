import { Loader2, Sparkles } from "lucide-react";

// Route-level fallback while the (dynamic, cookie-reading) page streams in —
// mirrors the AppGate FullScreenLoader so first paint feels continuous.
export default function Loading() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background">
      <span className="flex size-12 animate-pulse items-center justify-center rounded-2xl bg-primary text-primary-foreground">
        <Sparkles className="size-6" />
      </span>
      <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
    </div>
  );
}
