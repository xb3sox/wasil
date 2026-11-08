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
  },
  en: {
    title: "Page not found",
    desc: "The link you opened is broken or has moved.",
    cta: "Back home",
  },
} as const;

export default async function NotFound() {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const lang: "ar" | "en" = saved === "en" ? "en" : "ar";
  const c = COPY[lang];
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-background px-4 text-center">
      <BrandMark size={56} rounded="rounded-2xl" className="mb-3" />
      <p className="text-sm font-bold tabular-nums text-muted-foreground" aria-hidden>
        404
      </p>
      <h1 className="text-2xl font-bold tracking-tight rtl:tracking-normal">{c.title}</h1>
      <p className="text-sm text-muted-foreground">{c.desc}</p>
      <Link href="/" className={buttonVariants({ className: "mt-4" })}>
        {c.cta}
      </Link>
    </main>
  );
}
