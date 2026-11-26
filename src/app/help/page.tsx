import Link from "next/link";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { BrandMark } from "@/components/shared/brand-mark";
import { Input } from "@/components/ui/input";
import { buttonVariants } from "@/components/ui/button";
import { HELP_CATEGORIES } from "@/components/app/help/help-faq";
import { marketing } from "@/lib/i18n/dicts/marketing";

/**
 * Public help center (server-rendered, bilingual via the wasil_lang cookie —
 * same pattern as the legal pages; route pages live outside the I18nProvider).
 * FAQ content is the shared HELP_CATEGORIES module (ISSUE-060 / DS-22) — the
 * same data the in-app Help view renders, so the two surfaces cannot drift.
 * Native <details>/<summary> accordions keep this page JS-free while staying
 * keyboard-accessible; row treatment mirrors the in-app accordion rows.
 *
 * Search (WAVE-F): progressive enhancement via a tiny inline script in this
 * same file. A React "use client" sub-component cannot live in a server
 * component module (mixed directives are not allowed), so the filter is
 * plain DOM JS over data attributes: with JS off, every row renders (nothing
 * is hidden by default) and the input is simply inert.
 */
const COPY = {
  ar: {
    title: "مركز المساعدة",
    sub: "أجوبة سريعة عن أكثر الأسئلة شيوعًا حول واصل AI.",
    cta: "العودة للرئيسية",
    contact: "لم تجد ما تبحث عنه؟ راسلنا:",
    searchPh: "ابحث في الأسئلة…",
    searchLabel: "ابحث في الأسئلة الشائعة",
    noResults: "لا توجد نتائج مطابقة لبحثك.",
    start: "ابدأ مجانًا",
  },
  en: {
    title: "Help Center",
    sub: "Quick answers to the most common questions about Wasil AI.", // F-12: brand typo
    cta: "Back to home",
    contact: "Didn't find what you need? Email us:",
    searchPh: "Search questions…",
    searchLabel: "Search the FAQ",
    noResults: "No matching questions.",
    start: "Start free",
  },
} as const;

// Client-side FAQ filter — progressive enhancement only. Query rows carry
// data-help-q (+ data-help-syn, ISSUE-107 P3-2: synonym haystack — the
// attribute mirrors help-faq.ts syn and joins the match target); categories
// carry data-help-cat. Matching mirrors the in-app view: the query splits
// into terms (>=2 chars) and EVERY term must appear in the row haystack
// (syn + visible text). No framework, no hydration, no default-hidden
// content (JS-off shows everything).
const SEARCH_SCRIPT = `(function () {
  var input = document.getElementById("help-search");
  if (!input) return;
  var rows = Array.prototype.slice.call(document.querySelectorAll("[data-help-q]"));
  var sections = Array.prototype.slice.call(document.querySelectorAll("[data-help-cat]"));
  var empty = document.getElementById("help-empty");
  input.addEventListener("input", function () {
    var q = input.value.trim().toLowerCase();
    var terms = q.split(/\\s+/).filter(function (t) { return t.length >= 2; });
    var any = false;
    rows.forEach(function (row) {
      var hay = ((row.getAttribute("data-help-syn") || "") + " " + row.textContent).toLowerCase();
      var match = !q || terms.length === 0 || terms.every(function (t) { return hay.indexOf(t) !== -1; });
      row.hidden = !match;
      if (match) any = true;
    });
    sections.forEach(function (sec) {
      sec.hidden = sec.querySelectorAll("[data-help-q]:not([hidden])").length === 0;
    });
    if (empty) empty.hidden = !(q && !any);
  });
})();`;

// Cookie-aware per-route metadata (ISSUE-109 A3-01/02/04): /help previously
// exported only a title — the root layout's canonical "/" and og:url/og:title
// (the landing's) leaked through Next's shallow merge, telling crawlers this
// page is a duplicate of the homepage while sitemap.ts listed it for indexing.
// Now: own canonical, own og card, own description, per locale.
export async function generateMetadata(): Promise<Metadata> {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const lang: "ar" | "en" = saved === "en" ? "en" : "ar";
  const m = marketing[lang].landing;
  return {
    title: m.metaHelpTitle,
    description: m.metaHelpDesc,
    alternates: { canonical: "/help" },
    openGraph: {
      title: m.metaHelpTitle,
      description: m.metaHelpDesc,
      url: "/help",
    },
  };
}

export default async function HelpPage() {
  const saved = (await cookies()).get("wasil_lang")?.value;
  const lang: "ar" | "en" = saved === "en" ? "en" : "ar";
  const c = COPY[lang];
  const categories = HELP_CATEGORIES[lang];
  return (
    /* Header scale now matches the section-head rhythm used across the
       marketing surfaces (WAVE-F): text-3xl → sm:text-4xl. */
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14">
      {/* The real platform mark (BrandMark, ISSUE-048/DS-01); size unified at
          28 with the legal pages (WAVE-F). */}
      <Link href="/" className="mb-8 inline-flex items-center gap-2.5 self-start rounded-sm text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <BrandMark size={28} rounded="rounded-lg" />
        {/* F-12: brand follows the UI language */}
        {lang === "en" ? "Wasil AI" : "واصل AI"}
      </Link>
      <h1 className="text-3xl font-bold tracking-tight rtl:tracking-normal sm:text-4xl">{c.title}</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{c.sub}</p>

      {/* Search — progressive enhancement; JS-off keeps the full FAQ. */}
      <div className="mt-6">
        <label htmlFor="help-search" className="sr-only">
          {c.searchLabel}
        </label>
        <Input id="help-search" type="search" placeholder={c.searchPh} className="max-w-md" autoComplete="off" />
      </div>
      <p id="help-empty" hidden className="mt-4 text-sm font-medium text-muted-foreground">
        {c.noResults}
      </p>

      {/* Categorized like the in-app view; rows use the same treatment
          (divide-y card, px-4, semibold summary, rotate-on-open marker). */}
      {categories.map((cat) => (
        <section key={cat.id} className="mt-6" aria-labelledby={`help-cat-${cat.id}`} data-help-cat>
          <h2 id={`help-cat-${cat.id}`} className="mb-2 text-sm font-semibold text-muted-foreground">
            {cat.title}
          </h2>
          <div className="divide-y rounded-xl border bg-card">
            {cat.faqs.map((f, i) => (
              <details key={i} className="group px-4 py-3 open:bg-muted/30" data-help-q data-help-syn={f.syn ?? ""}>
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
          className="inline-block min-h-11 rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-0"
        >
          support@wasil.ai
        </a>
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link href="/" className={buttonVariants({ variant: "outline", className: "min-h-11 rounded-full px-5" })}>
          {c.cta}
        </Link>
        {/* Secondary conversion path — same pill the landing CTAs use. */}
        <Link href="/login?mode=signup" className={buttonVariants({ className: "min-h-11 rounded-full px-5" })}>
          {c.start}
        </Link>
      </div>

      {/* Progressive-enhancement filter script — placed after the content it
          queries; runs inline during parse, no hydration dependency. */}
      <script dangerouslySetInnerHTML={{ __html: SEARCH_SCRIPT }} />
    </main>
  );
}
