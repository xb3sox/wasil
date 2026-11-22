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
 *
 * Body sectionizer (WAVE-F): the dict body is one string; it is split on
 * blank lines (\n\n), and blocks starting with "## " render as real <h2>s
 * (marker stripped) with anchor ids. Purely data-driven — the current single
 * paragraph renders exactly as before. When the body ever carries ≥3 "## "
 * sections, a TOC chip row appears automatically.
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

  // Light sectionizer: blank-line-separated blocks; "## " marks an h2.
  const blocks = body
    .split(/\n\n+/)
    .map((b) => b.trim())
    .filter(Boolean);
  // Two-phase derivation (no closure mutation): first collect the block
  // indices that are h2s, then number them sec-1..n in document order.
  const h2Positions = blocks
    .map((b, i) => (b.startsWith("## ") ? i : -1))
    .filter((i) => i !== -1);
  const parsed = blocks.map((b, i) => {
    const pos = h2Positions.indexOf(i);
    return b.startsWith("## ")
      ? { isH2: true as const, id: `sec-${pos + 1}`, text: b.replace(/^##\s*/, "") }
      : { isH2: false as const, id: undefined, text: b };
  });
  const toc = h2Positions.map((blockIdx, n) => ({
    id: `sec-${n + 1}`,
    text: blocks[blockIdx]!.replace(/^##\s*/, ""),
  }));

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-4 py-10 sm:px-6 sm:py-14">
      <Link href="/" className="mb-8 inline-flex items-center gap-2 self-start rounded-sm text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <BrandMark size={28} rounded="rounded-lg" />
        {/* F-12: brand follows the UI language */}
        {lang === "en" ? "Wasil AI" : "واصل AI"}
      </Link>
      <h1 className="text-3xl font-bold tracking-tight rtl:tracking-normal md:text-4xl">{title}</h1>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-warning/10 px-2.5 py-1 text-xs font-bold text-warning">
          <Scale className="size-3.5" aria-hidden />
          {l.legalDraftBadge}
        </span>
        {/* Reading-surface metadata — legal documents need a fixed reference
            point; without it the page reads as undated and mutable. Dict-driven
            (landing.legalUpdated) so both languages stay in sync. */}
        <span className="text-xs text-muted-foreground">{l.legalUpdated}</span>
      </div>
      {/* TOC chip row — only when the body actually carries ≥3 sections
          (data-safe: today's single-paragraph bodies render none). */}
      {toc.length >= 3 ? (
        <nav
          aria-label={l.legalTocLabel}
          className="mt-6 flex flex-wrap gap-2 rounded-xl border bg-muted/30 p-3"
        >
          {toc.map((t) => (
            <a
              key={t.id}
              href={`#${t.id}`}
              className="rounded-full border bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {t.text}
            </a>
          ))}
        </nav>
      ) : null}
      <div className="mt-5 lg:flex lg:items-start lg:gap-6">
        {/* Body is the PRIMARY reading surface — foreground/80, not the muted
            secondary tone (long-form text at muted contrast was the audit's
            top reading-experience finding). Muted stays for metadata.
            flex gap-* per the styling law (ISSUE-045 — never space-y-*). */}
        <article className="min-w-0 flex-1 flex flex-col gap-4 text-base leading-loose text-foreground/80">
          {parsed.map((p, i) =>
            p.isH2 ? (
              <h2 key={i} id={p.id} className="scroll-mt-24 text-lg font-bold text-foreground">
                {p.text}
              </h2>
            ) : (
              <p key={i} className="whitespace-pre-line">
                {p.text}
              </p>
            ),
          )}
        </article>
        {/* Sticky side chip (lg+) — the Terms↔Privacy cross-link stays one
            glance/one click away while reading long legal copy. The
            translucent bg + blur are functional here: body text scrolls
            beneath the sticky chip and must stay readable through it. */}
        <aside className="hidden w-44 shrink-0 lg:block">
          <div className="sticky top-6">
            <Link
              href={otherHref}
              className="flex w-full items-center justify-center gap-1.5 rounded-full border bg-card/90 px-3.5 py-2 text-xs font-semibold backdrop-blur-sm transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <Scale className="size-3.5" aria-hidden />
              {otherLabel}
            </Link>
          </div>
        </aside>
      </div>
      {/* shadcn Separator — was a raw <hr>. ISSUE-127 P18: bg-border/70
          matches the internal-hairline tier (footer separator twin — kit
          default bg-border renders one step heavy). */}
      <Separator className="my-8 bg-border/70" />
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
