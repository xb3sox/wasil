"use client";
// Landing sections — facts band, features, how-it-works, solutions, pricing,
// FAQ, final CTA, and footer. All copy via the "landing.*" dictionary.

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { BrandMark } from "@/components/shared/brand-mark";
import { IconChip } from "@/components/shared/ui-bits";
import {
  ArrowRight,
  BarChart3,
  Building2,
  CalendarCheck,
  Check,
  ChevronUp,
  Clock3,
  FlaskConical,
  FolderUp,
  Globe,
  KeyRound,
  Languages,
  MessageCircle,
  Minus,
  PenLine,
  Quote,
  Rocket,
  ScrollText,
  ShieldCheck,
  ShoppingCart,
  Briefcase,
  Star,
  Target,
  Timer,
  TrendingUp,
  UserCheck,
  Users,
  Wand2,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Marquee } from "@/components/ui/marquee";
import { Separator } from "@/components/ui/separator";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { fmtNumber, fmtSAR } from "@/lib/format";
import { PLANS } from "@/lib/plans";

/* ── Shared helpers ──────────────────────────────────────────────── */

export function scrollToSection(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  // Native hash navigation moves focus to the target; our preventDefault'd
  // smooth-scroll didn't — do it explicitly so keyboard/SR users land on the
  // section, not on the trigger they came from. tabIndex={-1} on the section
  // makes it focusable without joining the Tab order (same pattern as #main).
  el.focus({ preventScroll: true });
}

// One source of truth for the landing tile surface (ISSUE-078: was duplicated
// verbatim across 8 call sites). Callers add their own flex-col / padding /
// gradient on top. Deliberately a class string, not the shadcn Card primitive:
// Card's foreign defaults (rounded-xl py-6 shadow-sm gap-6) would need more
// override classes per use than the raw article element — and `article`/
// `figure` carry better semantics for self-contained marketing tiles.
const TILE_SURFACE = "card-hover h-full rounded-2xl border bg-card";

function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? undefined : { opacity: 0, y: 20 }}
      whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

function SectionHead({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  const { lang } = useI18n();
  return (
    <Reveal className="mx-auto max-w-2xl text-center">
      {/* shadcn Badge with the `soft` variant — was a hand-rolled chip span. */}
      <Badge variant="soft" className="rounded-full px-3 py-1 font-bold">
        {eyebrow}
      </Badge>
      <h2 className="mt-3 text-3xl font-bold text-balance md:text-4xl">{title}</h2>
      {sub ? (
        <p className={cn("mt-4 text-muted-foreground", lang === "ar" ? "leading-loose" : "leading-relaxed")}>
          {sub}
        </p>
      ) : null}
    </Reveal>
  );
}

function IconTile({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  // Delegates to the shared IconChip (ISSUE-059) — one chip grammar everywhere.
  return <IconChip icon={Icon} size="lg" className={cn("rounded-xl", className)} />;
}

/* ── Facts band (honest product capabilities) ────────────────────── */

const FACTS: { icon: LucideIcon; valueKey: string; labelKey: string }[] = [
  { icon: Timer, valueKey: "landing.fact1Value", labelKey: "landing.fact1Label" },
  { icon: Clock3, valueKey: "landing.fact2Value", labelKey: "landing.fact2Label" },
  { icon: Languages, valueKey: "landing.fact3Value", labelKey: "landing.fact3Label" },
  { icon: UserCheck, valueKey: "landing.fact4Value", labelKey: "landing.fact4Label" },
];

export function FactsBand() {
  const { t } = useI18n();
  return (
    <section className="border-y bg-muted/40">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-4 px-4 py-8 lg:grid-cols-4 lg:gap-5 lg:py-10">
        {FACTS.map((fact, i) => (
          <Reveal key={fact.valueKey} delay={i * 0.06} className="h-full">
            {/* KPI-card band (registry stats pattern, re-derived on our tile
                grammar — ISSUE-081). Values stay textual: no count-up, no
                fabricated numerics (ISSUE-078 rejection stands). Labels wrap
                instead of truncating — Arabic labels used to clip. */}
            <article
              className={cn(
                TILE_SURFACE,
                // Vertical on phones — "عربي/إنجليزي" cannot fit a horizontal
                // icon+text row in a ~170px card (caused 13px overflow at
                // 390px); horizontal from sm up keeps the band compact.
                "flex flex-col items-start gap-2.5 p-4 sm:flex-row sm:items-center sm:gap-3.5 sm:p-5",
              )}
            >
              <IconTile icon={fact.icon} className="size-10 shrink-0 rounded-lg sm:size-11" />
              <div className="min-w-0">
                <p className="text-xl font-bold text-primary sm:text-2xl">{t(fact.valueKey)}</p>
                <p className="mt-0.5 text-xs leading-snug text-muted-foreground sm:text-sm">
                  {t(fact.labelKey)}
                </p>
              </div>
            </article>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ── Trust strip (anonymized customer quotes) ─────────────────────── */

// Hardcoded (not via the dict) because t() only resolves strings, not arrays.
const TRUST_QUOTES: {
  quote: { ar: string; en: string };
  name: { ar: string; en: string };
  role: { ar: string; en: string };
}[] = [
  {
    quote: {
      ar: "ركّبنا الوكيل في أقل من ساعة — الآن يرد على أسئلة الشحن والمنتجات فورًا، وفريقنا يشتغل على الطلبات بدل الردود المتكررة.",
      en: "We set up the agent in under an hour — it now answers shipping and product questions instantly, and our team focuses on orders instead of repetitive replies.",
    },
    name: { ar: "أبو فهد", en: "Abu Fahad" },
    role: { ar: "صاحب متجر إلكتروني", en: "E-commerce store owner" },
  },
  {
    quote: {
      ar: "أكثر شي عجبني إنه يجاوب بالعربي بشكل طبيعي، ويؤهّل العملاء ويحجز المعاينات مباشرة. طلبات المساء زادت بوضوح.",
      en: "What impressed us most is how naturally it speaks Arabic, qualifies leads, and books viewings on the spot. Evening requests clearly went up.",
    },
    name: { ar: "سعود ع.", en: "Saud O." },
    role: { ar: "مدير عمليات عقارية", en: "Real-estate operations manager" },
  },
  {
    quote: {
      ar: "المرضى يحجزون من الموقع أو الواتساب بدون انتظار، والردود مهذبة وواضحة، والتسليم للموظفة سلس عند التدخل البشري.",
      en: "Patients book from the website or WhatsApp without waiting, replies are polite and clear, and handoff to our staff is seamless.",
    },
    name: { ar: "د. نورة ق.", en: "Dr. Noura Q." },
    role: { ar: "مديرة عيادة", en: "Clinic manager" },
  },
];

export function TrustStrip() {
  const { t, lang, dir } = useI18n();
  // Reduced motion: the CSS marquee is disabled globally, so fall back to the
  // static grid instead of an unreachable (cut-off) ticker.
  const reduce = useReducedMotion();

  const quoteCard = (q: (typeof TRUST_QUOTES)[number]) => (
    <figure className={cn(TILE_SURFACE, "flex w-[320px] flex-col p-6 sm:w-[400px]")}>
      <Quote className="size-5 text-primary/50" aria-hidden />
      <blockquote className="mt-3 flex-1 text-sm leading-relaxed text-muted-foreground">
        {q.quote[lang]}
      </blockquote>
      <figcaption className="mt-4 text-sm">
        <span className="font-bold">{q.name[lang]}</span>
        <span className="text-muted-foreground"> · {q.role[lang]}</span>
      </figcaption>
      <div className="mt-3 flex gap-0.5" aria-hidden>
        {Array.from({ length: 5 }).map((_, s) => (
          <Star key={s} className="size-4 fill-warning text-warning" />
        ))}
      </div>
      <span className="sr-only">5/5</span>
    </figure>
  );

  return (
    <section
      className="py-16 md:py-24"
      aria-label={t("landing.trustAria")}
    >
      <div className="mx-auto max-w-7xl px-4">
        <Reveal className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-bold text-balance md:text-3xl">
            {t("landing.trustTitle")}
          </h2>
          {/* Honesty label — these are illustrative personas, not verifiable
              customer testimonials; presenting them unlabeled is a compliance risk. */}
          <p className="mt-2 text-xs text-muted-foreground">{t("landing.trustNote")}</p>
        </Reveal>
        {reduce ? (
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {TRUST_QUOTES.map((q) => (
              <Reveal key={q.role.en} className="h-full">
                {quoteCard(q)}
              </Reveal>
            ))}
          </div>
        ) : (
          /* Infinite testimonial ticker (@magicui/marquee — ISSUE-078).
             Repeated copies are aria-hidden inside Marquee; RTL reverses the
             scroll so quotes move in the reading direction; edge fade keeps
             cards from hard-clipping at the container sides. */
          <Reveal className="relative mt-10">
            <Marquee
              pauseOnHover
              reverse={dir === "rtl"}
              className="[--duration:60s] [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]"
            >
              {TRUST_QUOTES.map((q) => (
                <div key={q.role.en} className="pe-0">
                  {quoteCard(q)}
                </div>
              ))}
            </Marquee>
          </Reveal>
        )}
      </div>
    </section>
  );
}

/* ── Features / differentiators ──────────────────────────────────── */

const FEATURES: { icon: LucideIcon; titleKey: string; descKey: string }[] = [
  { icon: Languages, titleKey: "landing.feature1Title", descKey: "landing.feature1Desc" },
  { icon: Target, titleKey: "landing.feature2Title", descKey: "landing.feature2Desc" },
  { icon: Wand2, titleKey: "landing.feature3Title", descKey: "landing.feature3Desc" },
  { icon: ShieldCheck, titleKey: "landing.feature4Title", descKey: "landing.feature4Desc" },
  { icon: Users, titleKey: "landing.feature5Title", descKey: "landing.feature5Desc" },
  { icon: BarChart3, titleKey: "landing.feature6Title", descKey: "landing.feature6Desc" },
];

// Decorative sample heights (of a 72-unit viewBox) for the 7-day bar chart.
const CHART_BARS = [30, 42, 36, 52, 44, 62, 50];
const CHART_FILLS = ["fill-chart-1", "fill-chart-2", "fill-chart-3", "fill-chart-4", "fill-chart-5"];

// Sample outcome stat chip for the featured analytics tile.
function MetricChip({ value, delta, label, lang }: { value: number; delta: string; label: string; lang: string }) {
  return (
    <div className="rounded-xl border bg-background/60 px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="text-xl font-bold tabular-nums">{fmtNumber(value, lang)}</span>
        {/* dir="ltr" keeps "+18%" as a single LTR run inside RTL copy. */}
        <span className="flex items-center gap-1 text-xs font-semibold text-success" dir="ltr">
          <TrendingUp className="size-3.5" aria-hidden />
          {delta}
        </span>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

export function Features() {
  const { t, lang } = useI18n();
  return (
    <section id="features" tabIndex={-1} className="scroll-mt-24 py-16 md:py-24 focus-visible:outline-none">
      <div className="mx-auto max-w-7xl px-4">
        <SectionHead
          eyebrow={t("landing.featuresEyebrow")}
          title={t("landing.featuresTitle")}
          sub={t("landing.featuresSub")}
        />
        {/* Bento: analytics (2-col) + chat tiles lead; the wide compact slots
            keep every lg row gap-free. md:col-span-2 on tile A also covers lg
            and avoids a sparse-grid hole at md. */}
        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          <Reveal className="md:col-span-2">
            <article className={cn(TILE_SURFACE, "bg-gradient-to-b from-primary/5 to-transparent p-6")}>
              <IconTile icon={BarChart3} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature6Title")}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("landing.feature6Desc")}</p>
              {/* Bars grow bottom-up, left→right in both directions (SVG is
                  never mirrored); the caption stays logical via text-end. */}
              <div className="mt-5 rounded-xl border bg-muted/30 p-4">
                <span className="sr-only">
                  {`${t("landing.metricConvos")}: ${fmtNumber(128, lang)} · ${t("landing.metricLeads")}: ${fmtNumber(34, lang)} · ${t("landing.metricAppts")}: ${fmtNumber(12, lang)} · ${t("landing.chartLast7")} · ${t("landing.chartSampleNote")}`}
                </span>
                <svg viewBox="0 0 280 72" className="h-20 w-full" aria-hidden="true" focusable="false">
                  {CHART_BARS.map((h, i) => (
                    <rect
                      key={i}
                      x={i * 40 + 8}
                      y={72 - h}
                      width={24}
                      height={h}
                      rx={3}
                      className={CHART_FILLS[i % CHART_FILLS.length]}
                    />
                  ))}
                  <polyline
                    points={CHART_BARS.map((h, i) => `${i * 40 + 20},${72 - h}`).join(" ")}
                    className="stroke-foreground/50"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                </svg>
                <p className="mt-2 text-end text-xs text-muted-foreground">
                  {t("landing.chartLast7")} · {t("landing.chartSampleNote")}
                </p>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <MetricChip value={128} delta="+18%" label={t("landing.metricConvos")} lang={lang} />
                <MetricChip value={34} delta="+12%" label={t("landing.metricLeads")} lang={lang} />
                <MetricChip value={12} delta="+25%" label={t("landing.metricAppts")} lang={lang} />
              </div>
            </article>
          </Reveal>
          <Reveal className="md:col-span-2 lg:col-span-1" delay={0.07}>
            <article className={cn(TILE_SURFACE, "bg-gradient-to-b from-primary/5 to-transparent p-6")}>
              <IconTile icon={Languages} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature1Title")}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("landing.feature1Desc")}</p>
              {/* Self-contained demo exchange: customer bubble at inline-start,
                  agent reply pushed to inline-end via ms-auto. */}
              <div className="mt-5 flex flex-col gap-2.5">
                <p className="w-fit max-w-[85%] rounded-2xl rounded-es-sm border bg-card px-3.5 py-2 text-sm leading-relaxed shadow-sm">
                  {t("landing.bentoArQ")}
                </p>
                <p className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-ee-sm bg-primary px-3.5 py-2 text-sm leading-relaxed text-primary-foreground">
                  {t("landing.bentoArReply")}
                </p>
              </div>
            </article>
          </Reveal>
          {FEATURES.slice(1, 5).map((f, i) => (
            <Reveal
              key={f.titleKey}
              delay={(i % 3) * 0.07}
              className={cn(i === 0 || i === 3 ? "lg:col-span-2" : undefined)}
            >
              <article className={cn(TILE_SURFACE, "p-5")}>
                <IconTile icon={f.icon} />
                <h3 className="mt-4 text-lg font-bold">{t(f.titleKey)}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(f.descKey)}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── How it works ────────────────────────────────────────────────── */

const STEPS: { icon: LucideIcon; titleKey: string; descKey: string }[] = [
  { icon: PenLine, titleKey: "landing.howStep1Title", descKey: "landing.howStep1Desc" },
  { icon: FolderUp, titleKey: "landing.howStep2Title", descKey: "landing.howStep2Desc" },
  { icon: FlaskConical, titleKey: "landing.howStep3Title", descKey: "landing.howStep3Desc" },
  { icon: Rocket, titleKey: "landing.howStep4Title", descKey: "landing.howStep4Desc" },
];

export function HowItWorks() {
  const { t, lang } = useI18n();
  const reduce = useReducedMotion();
  return (
    <section id="how" tabIndex={-1} className="scroll-mt-24 bg-muted/40 py-16 md:py-24 focus-visible:outline-none">
      <div className="mx-auto max-w-7xl px-4">
        <SectionHead eyebrow={t("landing.howEyebrow")} title={t("landing.howTitle")} sub={t("landing.howSub")} />
        <div className="relative isolate mt-12">
          {/* Desktop connector rail (lg only): dashed line behind the step
              chips, visible in the gaps between cards. isolate + -z-10 keep it
              under the cards even mid-Reveal. transform-origin follows the
              reading direction; a static line renders under reduced motion. */}
          {reduce ? (
            <div
              aria-hidden
              className="absolute top-[45px] hidden start-[12.5%] end-[12.5%] border-t-2 border-dashed border-primary/30 lg:block"
            />
          ) : (
            <motion.div
              aria-hidden
              className="absolute top-[45px] hidden start-[12.5%] end-[12.5%] border-t-2 border-dashed border-primary/30 lg:block"
              initial={{ scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.9, ease: "easeOut" }}
              style={{ transformOrigin: lang === "ar" ? "right" : "left" }}
            />
          )}
          <ol className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.titleKey}>
                <Reveal delay={i * 0.08} className="h-full">
                  <article className={cn(TILE_SURFACE, "p-6")}>
                    <div className="flex items-start justify-between">
                      <span className="flex size-11 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground shadow-sm">
                        {fmtNumber(i + 1, lang)}
                      </span>
                      <step.icon className="size-5 text-muted-foreground/60" aria-hidden />
                    </div>
                    <h3 className="mt-4 text-lg font-bold">
                      {fmtNumber(i + 1, lang)}. {t(step.titleKey)}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(step.descKey)}</p>
                  </article>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/* ── Solutions by industry ───────────────────────────────────────── */

const SOLUTIONS: {
  icon: LucideIcon;
  titleKey: string;
  descKey: string;
  qKey: string;
  aKey: string;
}[] = [
  { icon: ShoppingCart, titleKey: "landing.solEcomTitle", descKey: "landing.solEcomDesc", qKey: "landing.solEcomQ", aKey: "landing.solEcomA" },
  { icon: Building2, titleKey: "landing.solRealtorTitle", descKey: "landing.solRealtorDesc", qKey: "landing.solRealtorQ", aKey: "landing.solRealtorA" },
  { icon: Briefcase, titleKey: "landing.solProTitle", descKey: "landing.solProDesc", qKey: "landing.solProQ", aKey: "landing.solProA" },
  { icon: CalendarCheck, titleKey: "landing.solApptTitle", descKey: "landing.solApptDesc", qKey: "landing.solApptQ", aKey: "landing.solApptA" },
];

export function Solutions() {
  const { t } = useI18n();
  return (
    <section id="solutions" tabIndex={-1} className="scroll-mt-24 py-16 md:py-24 focus-visible:outline-none">
      <div className="mx-auto max-w-7xl px-4">
        <SectionHead
          eyebrow={t("landing.solutionsEyebrow")}
          title={t("landing.solutionsTitle")}
          sub={t("landing.solutionsSub")}
        />
        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {SOLUTIONS.map((s, i) => (
            <Reveal key={s.titleKey} delay={i * 0.06} className="h-full">
              <article className={cn(TILE_SURFACE, "flex flex-col p-6")}>
                <IconTile icon={s.icon} />
                <h3 className="mt-4 text-lg font-bold">{t(s.titleKey)}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(s.descKey)}</p>
                {/* Mini live scenario — customer asks (inline-start), agent
                    answers (inline-end). Logical classes keep it RTL-safe;
                    mt-auto pins the exchange to the card bottom so all four
                    align despite differing copy lengths. */}
                <div className="mt-auto flex flex-col gap-2 pt-5" aria-hidden>
                  <p className="w-fit max-w-[85%] rounded-2xl rounded-es-sm border bg-muted/40 px-3 py-1.5 text-xs leading-relaxed">
                    {t(s.qKey)}
                  </p>
                  <p className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-ee-sm bg-primary px-3 py-1.5 text-xs leading-relaxed text-primary-foreground">
                    {t(s.aKey)}
                  </p>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── Comparison vs global platforms (category-level, honest) ─────── */

// Every "Wasil" cell is a verified platform fact (see docs/security-endpoint-audit.md
// and src/lib/plans.ts); the "others" column describes category-level patterns
// published on global platforms' own sites — no named-competitor claims.
const COMPARISON_ROWS: {
  icon: LucideIcon;
  labelKey: string;
  wasilKey: string;
  othersKey: string;
}[] = [
  { icon: Languages, labelKey: "landing.cmpRow1Label", wasilKey: "landing.cmpRow1Wasil", othersKey: "landing.cmpRow1Others" },
  { icon: Timer, labelKey: "landing.cmpRow2Label", wasilKey: "landing.cmpRow2Wasil", othersKey: "landing.cmpRow2Others" },
  { icon: MessageCircle, labelKey: "landing.cmpRow3Label", wasilKey: "landing.cmpRow3Wasil", othersKey: "landing.cmpRow3Others" },
  { icon: Users, labelKey: "landing.cmpRow4Label", wasilKey: "landing.cmpRow4Wasil", othersKey: "landing.cmpRow4Others" },
  { icon: Rocket, labelKey: "landing.cmpRow5Label", wasilKey: "landing.cmpRow5Wasil", othersKey: "landing.cmpRow5Others" },
  { icon: Wand2, labelKey: "landing.cmpRow6Label", wasilKey: "landing.cmpRow6Wasil", othersKey: "landing.cmpRow6Others" },
];

export function Comparison() {
  const { t } = useI18n();
  return (
    <section id="comparison" tabIndex={-1} className="scroll-mt-24 py-16 md:py-24 focus-visible:outline-none">
      <div className="mx-auto max-w-5xl px-4">
        <SectionHead eyebrow={t("landing.cmpEyebrow")} title={t("landing.cmpTitle")} sub={t("landing.cmpSub")} />
        <Reveal className="mt-12">
          <div className="overflow-hidden rounded-2xl border bg-card">
            {/* Column headers (sm+ only — stacked cards below are self-explanatory
                via the check/minus markers). Grid auto-placement follows the
                inline direction, so columns flip correctly under RTL. */}
            <div className="hidden grid-cols-[0.85fr_1.35fr_1.3fr] sm:grid">
              <div className="px-5 py-3.5">
                <span className="sr-only">{t("landing.cmpRow1Label")}</span>
              </div>
              <div className="flex items-center gap-2 border-s border-border/70 bg-primary/5 px-4 py-3.5 text-sm font-bold text-primary">
                <Check className="size-4" aria-hidden />
                {t("landing.cmpColWasil")}
              </div>
              <div className="flex items-center gap-2 border-s border-border/70 px-4 py-3.5 text-sm font-bold text-muted-foreground">
                <Minus className="size-4" aria-hidden />
                {t("landing.cmpColOthers")}
              </div>
            </div>
            <ul className="divide-y divide-border/70">
              {COMPARISON_ROWS.map((row) => (
                <li
                  key={row.labelKey}
                  className="grid gap-3 px-4 py-4 sm:grid-cols-[0.85fr_1.35fr_1.3fr] sm:gap-0 sm:px-0 sm:py-0"
                >
                  <div className="flex items-center gap-2.5 sm:px-5 sm:py-4">
                    <row.icon className="size-4.5 shrink-0 text-muted-foreground/70" aria-hidden />
                    <span className="text-sm font-bold">{t(row.labelKey)}</span>
                  </div>
                  {/* Wasil cell — the check + tinted background carry the column
                      meaning on mobile where the header row is hidden. */}
                  <div className="flex items-start gap-2 rounded-xl bg-primary/5 px-3.5 py-3 sm:rounded-none sm:border-s sm:border-border/70 sm:px-4 sm:py-4">
                    <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span className="text-sm font-medium leading-relaxed">{t(row.wasilKey)}</span>
                  </div>
                  <div className="flex items-start gap-2 rounded-xl bg-muted/40 px-3.5 py-3 sm:rounded-none sm:border-s sm:border-border/70 sm:px-4 sm:py-4">
                    <Minus className="mt-0.5 size-4 shrink-0 text-muted-foreground/60" aria-hidden />
                    <span className="text-sm leading-relaxed text-muted-foreground">{t(row.othersKey)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ── Capabilities band (verified platform facts, no future promises) ─ */

const CAP_CHANNELS: { icon: LucideIcon; labelKey: string }[] = [
  { icon: Globe, labelKey: "landing.capWidget" },
  { icon: MessageCircle, labelKey: "landing.capWhatsapp" },
  { icon: Webhook, labelKey: "landing.capApi" },
  { icon: CalendarCheck, labelKey: "landing.capAppts" },
  { icon: Wand2, labelKey: "landing.capActions" },
  { icon: UserCheck, labelKey: "landing.capHandoff" },
];

const CAP_SECURITY: { icon: LucideIcon; labelKey: string }[] = [
  { icon: ShieldCheck, labelKey: "landing.capIsolation" },
  { icon: Users, labelKey: "landing.capRoles" },
  { icon: ScrollText, labelKey: "landing.capAudit" },
  { icon: KeyRound, labelKey: "landing.cap2fa" },
];

export function Capabilities() {
  const { t } = useI18n();
  return (
    <section className="bg-muted/40 py-16 md:py-24">
      <div className="mx-auto max-w-7xl px-4">
        <div className="grid gap-5 lg:grid-cols-2">
          <Reveal className="h-full">
            <div className={cn(TILE_SURFACE, "p-6")}>
              <h3 className="text-lg font-bold">{t("landing.capChannelsTitle")}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t("landing.capChannelsSub")}</p>
              <ul className="mt-5 flex flex-wrap gap-2.5">
                {CAP_CHANNELS.map((c) => (
                  <li
                    key={c.labelKey}
                    className="flex min-h-11 items-center gap-2 rounded-full border bg-background/60 px-3.5 py-2 text-sm font-medium sm:min-h-0"
                  >
                    <c.icon className="size-4 shrink-0 text-primary" aria-hidden />
                    {t(c.labelKey)}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
          <Reveal delay={0.07} className="h-full">
            <div className={cn(TILE_SURFACE, "p-6")}>
              <h3 className="text-lg font-bold">{t("landing.capSecurityTitle")}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t("landing.capSecuritySub")}</p>
              <ul className="mt-5 flex flex-wrap gap-2.5">
                {CAP_SECURITY.map((c) => (
                  <li
                    key={c.labelKey}
                    className="flex min-h-11 items-center gap-2 rounded-full border bg-background/60 px-3.5 py-2 text-sm font-medium sm:min-h-0"
                  >
                    <c.icon className="size-4 shrink-0 text-primary" aria-hidden />
                    {t(c.labelKey)}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ── Pricing ─────────────────────────────────────────────────────── */

const PLAN_KEYS = ["TRIAL", "STARTER", "GROWTH", "BUSINESS"] as const;

export function Pricing({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();
  return (
    <section id="pricing" tabIndex={-1} className="scroll-mt-24 bg-muted/40 py-16 md:py-24 focus-visible:outline-none">
      <div className="mx-auto max-w-7xl px-4">
        <SectionHead
          eyebrow={t("landing.pricingEyebrow")}
          title={t("landing.pricingTitle")}
          sub={t("landing.pricingSub")}
        />
        <div className="mt-14 grid items-stretch gap-5 md:grid-cols-2 xl:grid-cols-4">
          {PLAN_KEYS.map((key, i) => {
            const plan = PLANS[key];
            const popular = Boolean(plan.popular);
            const features = lang === "ar" ? plan.featuresAr : plan.featuresEn;
            return (
              <Reveal key={plan.id} delay={i * 0.07} className="h-full">
                <div className="relative h-full">
                  {popular ? (
                    <div aria-hidden className="absolute inset-x-0 -top-3.5 z-10 flex justify-center">
                      {/* shadcn Badge (default variant) + rounded-full — was a
                          hand-rolled span with the same tokens (ISSUE-078). */}
                      <Badge className="rounded-full px-3.5 py-1 text-xs font-bold shadow-md">
                        {t("landing.popularBadge")}
                      </Badge>
                    </div>
                  ) : null}
                  <article
                    className={cn(
                      TILE_SURFACE,
                      "relative flex flex-col p-6",
                      popular && "border-primary/40 shadow-xl ring-2 ring-primary",
                    )}
                  >
                    <h3 className="text-lg font-bold">{lang === "ar" ? plan.nameAr : plan.nameEn}</h3>
                    <p className="mt-4 flex items-baseline gap-1.5">
                      {plan.priceSAR === 0 ? (
                        <span className="text-3xl font-bold">{t("landing.priceFree")}</span>
                      ) : (
                        <>
                          <span className="text-3xl font-bold tabular-nums">
                            {fmtSAR(plan.priceSAR, lang)}
                          </span>
                          <span className="text-sm font-medium text-muted-foreground">
                            {t("landing.priceUnit")}
                          </span>
                        </>
                      )}
                    </p>
                    <ul className="mt-5 flex flex-col gap-2.5 border-t border-border/70 pt-4">
                      {features.map((f) => (
                        <li key={f} className="flex items-start gap-2 text-sm">
                          <Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
                          <span className="leading-relaxed text-muted-foreground">{f}</span>
                        </li>
                      ))}
                    </ul>
                    <Button
                      variant={popular ? "default" : "outline"}
                      className="mt-6 w-full"
                      onClick={() => onAuth("signup")}
                    >
                      {t("landing.pricingCta")}
                    </Button>
                  </article>
                </div>
              </Reveal>
            );
          })}
        </div>
        <Reveal className="mx-auto mt-10 max-w-2xl text-center">
          <p className={cn("text-sm text-muted-foreground", lang === "ar" ? "leading-loose" : "leading-relaxed")}>
            {t("landing.pricingNote")}
          </p>
          <p className="mt-2 text-sm font-semibold">{t("landing.pricingEnterprise")}</p>
          {/* Actionable contact — the enterprise line previously ended in dead text. */}
          <a
            href="mailto:sales@wasil.ai"
            className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline sm:min-h-0"
          >
            {t("landing.pricingEnterpriseCta")}
          </a>
        </Reveal>
      </div>
    </section>
  );
}

/* ── FAQ ─────────────────────────────────────────────────────────── */

const FAQ_KEYS = [
  { q: "landing.faqQ1", a: "landing.faqA1" },
  { q: "landing.faqQ2", a: "landing.faqA2" },
  { q: "landing.faqQ3", a: "landing.faqA3" },
  { q: "landing.faqQ4", a: "landing.faqA4" },
  { q: "landing.faqQ5", a: "landing.faqA5" },
] as const;

export function Faq() {
  const { t } = useI18n();
  // Two independent single-open accordions side by side (3 + 2) — CSS
  // columns/journal layout breaks Radix accordion item borders, and one
  // tall single column wasted half the viewport on lg.
  const columns = [FAQ_KEYS.slice(0, 3), FAQ_KEYS.slice(3)];
  return (
    <section id="faq" tabIndex={-1} className="scroll-mt-24 py-16 md:py-24 focus-visible:outline-none">
      <div className="mx-auto max-w-7xl px-4">
        <SectionHead eyebrow={t("landing.faqEyebrow")} title={t("landing.faqTitle")} />
        <Reveal className="mx-auto mt-10 max-w-5xl">
          <div className="grid items-start gap-5 lg:grid-cols-2">
            {columns.map((col, c) => (
              <Accordion
                key={c}
                type="single"
                collapsible
                className="rounded-2xl border bg-card px-5"
              >
                {col.map((item) => (
                  <AccordionItem key={item.q} value={item.q}>
                    <AccordionTrigger className="text-start text-[15px] font-semibold hover:no-underline">
                      {t(item.q)}
                    </AccordionTrigger>
                    <AccordionContent className="text-sm leading-loose text-muted-foreground">
                      {t(item.a)}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ── Final CTA ───────────────────────────────────────────────────── */

export function FinalCta({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t, lang } = useI18n();
  return (
    <section className="py-16 md:py-24">
      <div className="mx-auto max-w-7xl px-4">
        <Reveal>
          <div className="relative rounded-3xl border border-primary/20 bg-primary/5 px-6 py-14 text-center md:py-16">
            {/* Aurora decorations — grid overlay + drifting glow blobs at
                opposite corners. Clipped by the inner rounded frame. */}
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
              <div className="grid-pattern absolute inset-0 opacity-30" />
              <div className="aurora-drift absolute -start-24 -top-28 size-80 rounded-full bg-primary/15 blur-3xl" />
              <div className="aurora-drift absolute -bottom-28 -end-24 size-80 rounded-full bg-accent/25 blur-3xl [animation-delay:-5s]" />
            </div>
            <div className="relative z-10">
              <h2 className="text-3xl font-bold text-balance md:text-4xl">{t("landing.finalTitle")}</h2>
              <p
                className={cn(
                  "mx-auto mt-4 max-w-xl text-muted-foreground",
                  lang === "ar" ? "leading-loose" : "leading-relaxed",
                )}
              >
                {t("landing.finalSub")}
              </p>
              {/* ShimmerButton (vendored @magicui, ISSUE-085): pill geometry now
                  matches the hero CTA, and the hover-only sweep reads as feedback
                  — aurora-drift stays this surface's single authored moment. */}
              <ShimmerButton
                shimmerSize="0.25em"
                className="mt-8 h-12 px-8 text-base"
                onClick={() => onAuth("signup")}
              >
                {t("landing.finalCta")}
                {/* No size class — ShimmerButton auto-sizes svg icons like the kit Button. */}
                <ArrowRight className="flip-rtl" aria-hidden />
              </ShimmerButton>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ── Footer ──────────────────────────────────────────────────────── */

const FOOTER_ANCHORS = [
  { id: "features", key: "landing.navFeatures" },
  { id: "how", key: "landing.navHow" },
  { id: "solutions", key: "landing.navSolutions" },
  { id: "comparison", key: "landing.navCompare" },
  { id: "pricing", key: "landing.navPricing" },
  { id: "faq", key: "landing.navFaq" },
] as const;

export function SiteFooter() {
  const { t } = useI18n();
  const toTop = () => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };
  return (
    <footer className="border-t bg-card/40">
      <div className="mx-auto max-w-7xl px-4 py-12">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <p className="flex items-center gap-2.5 text-lg font-bold">
              {/* Shared BrandMark — one logo component everywhere (ISSUE-048). */}
              <BrandMark size={30} rounded="rounded-lg" />
              {t("brand")}
            </p>
            <p className="mt-3 max-w-sm text-sm leading-loose text-muted-foreground">
              {t("landing.footerTagline")}
            </p>
          </div>
          <nav aria-label={t("landing.footerProduct")}>
            <h3 className="text-sm font-bold">{t("landing.footerProduct")}</h3>
            <ul className="mt-4 flex flex-col gap-2.5">
              {FOOTER_ANCHORS.map((a) => (
                <li key={a.id}>
                  <a
                    href={`#${a.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToSection(a.id);
                    }}
                    className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {t(a.key)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label={t("landing.footerResources")}>
            <h3 className="text-sm font-bold">{t("landing.footerResources")}</h3>
            <ul className="mt-4 flex flex-col gap-2.5">
              <li>
                <Link
                  href="/legal/privacy"
                  className="rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {t("landing.footerPrivacy")}
                </Link>
              </li>
              <li>
                <Link
                  href="/legal/terms"
                  className="rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {t("landing.footerTerms")}
                </Link>
              </li>
              <li>
                <Link
                  href="/help"
                  className="rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {t("landing.footerHelp")}
                </Link>
              </li>
            </ul>
          </nav>
        </div>
        {/* shadcn Separator — was a border-t on the row container. */}
        <Separator className="mt-10" />
        <div className="flex flex-col items-center justify-between gap-3 pt-6 text-sm text-muted-foreground sm:flex-row">
          <p>{t("landing.footerRights")}</p>
          <button
            type="button"
            onClick={toTop}
            className="inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {t("landing.footerTop")}
            <ChevronUp className="size-4" aria-hidden />
          </button>
        </div>
      </div>
    </footer>
  );
}
