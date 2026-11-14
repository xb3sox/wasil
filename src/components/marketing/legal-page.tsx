import Link from "next/link";
import { cookies } from "next/headers";
import { Scale } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { BrandMark } from "@/components/shared/brand-mark";
import { marketing } from "@/lib/i18n/dicts/marketing";

/**
 * Standalone legal page (shared source of truth: the marketing dict used by
 * the landing-page legal dialogs). Server component — language follows the
 * same wasil_lang cookie that layout.tsx uses for <html lang/dir>.
 */
export function LegalPage({ section }: { section: "privacy" | "terms" }) {
  return <LegalPageInner section={section} />;
}

async function LegalPageInner({ section }: { section: "privacy" | "terms" }) {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const lang: "ar" | "en" = saved === "en" ? "en" : "ar";
  const l = lang === "en" ? marketing.en.landing : marketing.ar.landing;
  const title = section === "privacy" ? l.legalPrivacyTitle : l.legalTermsTitle;
  const body = section === "privacy" ? l.legalPrivacyBody : l.legalTermsBody;
  const otherHref = section === "privacy" ? "/legal/terms" : "/legal/privacy";
  const otherLabel = section === "privacy" ? l.legalTermsTitle : l.legalPrivacyTitle;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4 py-10 sm:py-14">
      <Link href="/" className="mb-8 inline-flex items-center gap-2 self-start text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">
        <BrandMark size={28} rounded="rounded-lg" />
        {/* F-12: brand follows the UI language */}
        {lang === "en" ? "Wasil AI" : "واصل AI"}
      </Link>
      <h1 className="text-2xl font-bold tracking-tight rtl:tracking-normal">{title}</h1>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-warning/10 px-2.5 py-1 text-xs font-bold text-warning">
          <Scale className="size-3.5" aria-hidden />
          {l.legalDraftBadge}
        </span>
        {/* Reading-surface metadata — legal documents need a fixed reference
            point; without it the page reads as undated and mutable. */}
        <span className="text-xs text-muted-foreground">
          {lang === "ar" ? "آخر تحديث: نوفمبر 2026" : "Last updated: November 2026"}
        </span>
      </div>
      {/* Body is the PRIMARY reading surface — foreground/80, not the muted
          secondary tone (long-form text at muted contrast was the audit's
          top reading-experience finding). Muted stays for metadata. */}
      <article className="mt-5 whitespace-pre-line text-[15px] leading-loose text-foreground/80">
        {body}
      </article>
      {/* shadcn Separator — was a raw <hr>. */}
      <Separator className="my-8" />
      <Link href={otherHref} className={buttonVariants({ variant: "outline", className: "w-fit min-h-11" })}>
        {otherLabel}
      </Link>
      <p className="mt-auto pt-10 text-xs text-muted-foreground">
        {/* F-12: exactly one brand string per language · suppressHydrationWarning:
            year can roll over between SSR and hydration (QA-21). */}
        <span suppressHydrationWarning>© {new Date().getFullYear()} {lang === "en" ? "Wasil AI" : "واصل AI"}</span>
      </p>
    </main>
  );
}
