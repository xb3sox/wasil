import Link from "next/link";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { BrandMark } from "@/components/shared/brand-mark";
import { buttonVariants } from "@/components/ui/button";
import { HELP_CATEGORIES } from "@/components/app/help/help-faq";

/**
 * Public help center (server-rendered, bilingual via the wasil_lang cookie —
 * same pattern as the legal pages; route pages live outside the I18nProvider).
 * FAQ content is the shared HELP_CATEGORIES module (ISSUE-060 / DS-22) — the
 * same data the in-app Help view renders, so the two surfaces cannot drift.
 * Native <details>/<summary> accordions keep this page JS-free while staying
 * keyboard-accessible; row treatment mirrors the in-app accordion rows.
 */
const COPY = {
  ar: {
    title: "مركز المساعدة",
    sub: "أجوبة سريعة عن أكثر الأسئلة شيوعًا حول واصل AI.",
    cta: "العودة للرئيسية",
    contact: "لم تجد ما تبحث عنه؟ راسلنا:",
  },
  en: {
    title: "Help Center",
    sub: "Quick answers to the most common questions about Wasil AI.", // F-12: brand typo
    cta: "Back to home",
    contact: "Didn't find what you need? Email us:",
  },
} as const;

// Without this export /help inherited the landing hero title in SERPs.
export const metadata: Metadata = {
  title: "مركز المساعدة — واصل AI | Help Center — Wasil AI",
  description: "أجوبة سريعة عن أكثر الأسئلة شيوعًا حول واصل AI. Quick answers to the most common questions about Wasil AI.",
};

export default async function HelpPage() {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const lang: "ar" | "en" = saved === "en" ? "en" : "ar";
  const c = COPY[lang];
  const categories = HELP_CATEGORIES[lang];
  return (
    /* Header scale now matches the in-app help-view (DS-22): text-xl → sm:text-2xl. */
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14">
      {/* The real platform mark (BrandMark, ISSUE-048/DS-01) — this page's
          Sparkles chip was the one surface that escaped the brand sweep. */}
      <Link href="/" className="mb-8 inline-flex items-center gap-2.5 self-start text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground">
        <BrandMark size={36} rounded="rounded-xl" />
        {/* F-12: brand follows the UI language */}
        {lang === "en" ? "Wasil AI" : "واصل AI"}
      </Link>
      <h1 className="text-xl font-bold tracking-tight rtl:tracking-normal sm:text-2xl">{c.title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{c.sub}</p>

      {/* Categorized like the in-app view; rows use the same treatment
          (divide-y card, px-4, semibold summary, rotate-on-open marker). */}
      {categories.map((cat) => (
        <section key={cat.id} className="mt-6" aria-labelledby={`help-cat-${cat.id}`}>
          <h2 id={`help-cat-${cat.id}`} className="mb-2 text-sm font-semibold text-muted-foreground">
            {cat.title}
          </h2>
          <div className="divide-y rounded-xl border bg-card">
            {cat.faqs.map((f, i) => (
              <details key={i} className="group px-4 py-3 open:bg-muted/30">
                <summary className="cursor-pointer list-none text-sm font-semibold marker:hidden focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 rounded-sm">
                  <span aria-hidden className="me-2 inline-block text-muted-foreground transition-transform flip-rtl group-open:rotate-90">
                    ›
                  </span>
                  {f.q}
                </summary>
                <p className="mt-2 ps-6 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      ))}

      {/* F-18: dir=auto — the AR sentence must read RTL even with a trailing LTR email.
          The address is a real mailto link — plain text was unusable for screen readers. */}
      <p className="mt-6 text-sm text-muted-foreground" dir="auto">
        {c.contact}{" "}
        <a
          href="mailto:support@wasil.ai"
          dir="ltr"
          className="inline-block min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline sm:min-h-0"
        >
          support@wasil.ai
        </a>
      </p>
      <Link href="/" className={buttonVariants({ variant: "outline", className: "mt-6 min-h-11" })}>
        {c.cta}
      </Link>
    </main>
  );
}
