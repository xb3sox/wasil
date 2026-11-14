import Link from "next/link";
import { cookies } from "next/headers";
import { buttonVariants } from "@/components/ui/button";
import { BrandMark } from "@/components/shared/brand-mark";

// Route pages render outside the I18nProvider (AppRoot lives in page.tsx), so
// copy is inline and bilingual — the language follows the same wasil_lang
// cookie that layout.tsx uses for <html lang/dir>.
const COPY = {
  ar: {
    title: "الصفحة غير موجودة",
    desc: "الرابط الذي فتحته غير صحيح أو تم نقله.",
    cta: "العودة للرئيسية",
    help: "مركز المساعدة",
    home: "الرئيسية",
  },
  en: {
    title: "Page not found",
    desc: "The link you opened is broken or has moved.",
    cta: "Back home",
    help: "Help Center",
    home: "Home",
  },
} as const;

export default async function NotFound() {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const lang: "ar" | "en" = saved === "en" ? "en" : "ar";
  const c = COPY[lang];
  return (
    /* relative + overflow-hidden: the soft blob behind the card must never
       create horizontal scroll (WAVE-F). */
    <main className="relative flex min-h-dvh flex-col items-center justify-center gap-2 overflow-hidden bg-background px-4 text-center">
      {/* Soft brand halo — depth without a bitmap, clipped by the main. */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 size-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/5 blur-3xl"
      />
      <BrandMark size={56} rounded="rounded-2xl" className="mb-3" />
      {/* The 404 numeral is the page's one display moment — stepped up to the
          static two-tone gradient the hero accent uses (WAVE-F). */}
      <p className="gradient-text text-7xl font-bold tabular-nums" aria-hidden>
        404
      </p>
      <h1 className="text-3xl font-bold tracking-tight rtl:tracking-normal">{c.title}</h1>
      <p className="text-sm text-muted-foreground">{c.desc}</p>
      <Link href="/" className={buttonVariants({ className: "mt-4 rounded-full px-6" })}>
        {c.cta}
      </Link>
      {/* Secondary paths — Help Center first (lost visitors usually want
          answers, not the homepage), then home. */}
      <div className="mt-2 flex items-center gap-4 text-sm">
        <Link
          href="/help"
          className="font-semibold text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
        >
          {c.help}
        </Link>
        <span aria-hidden className="text-border">
          |
        </span>
        <Link
          href="/"
          className="font-semibold text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
        >
          {c.home}
        </Link>
      </div>
    </main>
  );
}
