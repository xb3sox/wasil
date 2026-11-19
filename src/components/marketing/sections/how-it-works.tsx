"use client";

/* ── How it works — the build rail with per-step micro-mocks ───────
   ISSUE-108 made this a split layout (4 step cards + one big BuilderMock);
   the audit still read it as "7 tiles, 5 long text runs". Now the steps are
   UNBOXED rail items (numeral chip + title + one-line desc) and each step
   carries a micro-mock of that step's actual surface — builder form, source
   chips, playground exchange, site+widget. The mocks are the only boxed
   surfaces; the retired BuilderMock's content is distributed across them
   (no orphaned dict keys). Static by law (ISSUE-089) — mocks show, never
   play. */

import {
  Bot,
  FlaskConical,
  Link2,
  Lock,
  MessageCircle,
  PenLine,
  Rocket,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { GlyphStep, IconTile, LangPill, Reveal, SECTION_WRAP, SectionHead, SourceChips } from "./shared";

const STEPS: { icon: LucideIcon; titleKey: string; descKey: string }[] = [
  { icon: PenLine, titleKey: "landing.howStep1Title", descKey: "landing.howStep1Desc" },
  { icon: Link2, titleKey: "landing.howStep2Title", descKey: "landing.howStep2Desc" },
  { icon: FlaskConical, titleKey: "landing.howStep3Title", descKey: "landing.howStep3Desc" },
  { icon: Rocket, titleKey: "landing.howStep4Title", descKey: "landing.howStep4Desc" },
];

/** Step 1 micro-mock — the builder form: chrome strip (badge + 4-dot
 *  progress, step 3 active — the wizard's live step) over two fields: one
 *  filled, one FOCUSED (ring + a static 1px caret). Every label resolves
 *  from the howMock* dict keys. */
function BuilderFormMock() {
  const { t } = useI18n();
  return (
    <div className="overflow-hidden rounded-xl border bg-background">
      <div className="flex items-center gap-2 border-b border-border/60 bg-muted/40 px-3 py-2">
        <Bot className="size-3.5 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 truncate text-2xs font-bold">{t("landing.howMockBadge")}</p>
        <span className="ms-auto flex shrink-0 items-center gap-1" aria-hidden>
          {[0, 1, 2, 3].map((d) => (
            <span key={d} className={cn("size-1.5 rounded-full", d < 3 ? "bg-primary" : "bg-border")} />
          ))}
        </span>
      </div>
      <div className="flex flex-col gap-2 p-3">
        <div className="rounded-lg border bg-card px-2.5 py-1.5">
          <p className="text-2xs font-medium text-muted-foreground">{t("landing.howMockNameLabel")}</p>
          <p className="mt-0.5 truncate text-xs font-medium">{t("landing.howMockNameValue")}</p>
        </div>
        <div className="rounded-lg border bg-card px-2.5 py-1.5 ring-2 ring-primary/30">
          <p className="text-2xs font-medium text-muted-foreground">{t("landing.howMockGoalLabel")}</p>
          <p className="mt-0.5 flex items-center gap-1 text-xs font-medium">
            {t("landing.howMockGoalValue")}
            {/* Static caret — a focus affordance without motion. */}
            <span aria-hidden className="inline-block h-3.5 w-px self-stretch bg-primary" />
          </p>
        </div>
      </div>
    </div>
  );
}

/** Step 3 micro-mock — the playground: current-step caption, the bilingual
 *  pill (shared with the features bento), and the Q/A exchange. */
function PlaygroundMock() {
  const { t } = useI18n();
  return (
    <div className="rounded-xl border border-primary/20 bg-primary/5 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-2xs font-semibold text-muted-foreground">{t("landing.howMockStep")}</p>
      </div>
      <div className="mt-2.5">
        <LangPill />
      </div>
      <div className="mt-3 flex flex-col gap-2">
        <p className="w-fit max-w-[90%] rounded-2xl rounded-es-md border bg-card px-3 py-1.5 text-xs leading-relaxed shadow-sm">
          {t("landing.howMockPlayQ")}
        </p>
        <p className="ms-auto w-fit max-w-[90%] rounded-2xl rounded-ee-md bg-primary px-3 py-1.5 text-xs leading-relaxed text-primary-foreground">
          {t("landing.howMockPlayA")}
        </p>
      </div>
    </div>
  );
}

/** Step 4 micro-mock — the site + widget: a mini browser (chrome bar with
 *  window dots + a locked URL pill, wireframe content bars) with the widget
 *  launcher pinned at the bottom-end corner; publish-ready state + the
 *  honest WhatsApp sandbox chip below. */
function PublishMock() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-2">
      <div className="relative overflow-hidden rounded-xl border bg-background pb-8">
        <div className="flex items-center gap-1.5 border-b border-border/60 bg-muted/40 px-3 py-2">
          <span className="flex shrink-0 items-center gap-1" aria-hidden>
            <span className="size-1.5 rounded-full bg-border" />
            <span className="size-1.5 rounded-full bg-border" />
            <span className="size-1.5 rounded-full bg-border" />
          </span>
          <span
            dir="ltr"
            className="mx-auto flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-3xs text-muted-foreground"
          >
            <Lock className="size-2.5 shrink-0" aria-hidden />
            {t("landing.heroUrlPill")}
          </span>
        </div>
        <div className="flex flex-col gap-2 p-3" aria-hidden>
          <span className="h-2 w-2/3 rounded bg-muted" />
          <span className="h-2 w-1/2 rounded bg-muted" />
          <span className="h-2 w-3/5 rounded bg-muted" />
        </div>
        {/* Widget launcher — pinned with logical end inset; the reserved
            pb-8 keeps it clear of the wireframe bars. */}
        <span
          aria-hidden
          className="absolute bottom-2 end-2 flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md"
        >
          <MessageCircle className="size-4" />
        </span>
      </div>
      <p className="flex items-center gap-1.5 rounded-lg border border-success/25 bg-success/10 px-2.5 py-1.5 text-2xs font-semibold text-success">
        <Rocket className="size-3 shrink-0" aria-hidden />
        {t("landing.howMockPubState")}
      </p>
      <p className="flex items-center gap-1.5 text-2xs text-muted-foreground">
        <MessageCircle className="size-3 shrink-0 text-primary" aria-hidden />
        {t("landing.floatWhatsapp")}
        {/* Muted dot — sandbox state, never success green (honesty law). */}
        <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground/60" aria-hidden />
      </p>
    </div>
  );
}

export function HowItWorks() {
  const { t } = useI18n();
  return (
    /* Contrast band (DESIGN-DECISIONS §1.1): sits on bg-muted/40, so no top
       hairline — the band itself marks the paper→band transition. A MAJOR
       beat in the page rhythm (kept at py-20/28 while neighbors tightened). */
    <section
      id="how"
      tabIndex={-1}
      className="scroll-mt-24 bg-muted/40 py-20 md:py-28"
    >
      <div className={SECTION_WRAP}>
        {/* Editorial head — the second head grammar (typographic eyebrow,
            start-aligned) breaks the pill+H2 monotony of seven sections. */}
        <SectionHead
          align="start"
          variant="editorial"
          eyebrow={t("landing.howEyebrow")}
          title={t("landing.howTitle")}
        />
        {/* The build rail: four unboxed steps, each with its boxed micro-mock.
            md pairs 2×2; lg runs 4-across so the whole mechanism reads in one
            band. GlyphStep's "n / 4" carries the sequence — no connector line
            to mirror or breakpoint-switch. */}
        <ol className="mt-10 grid gap-x-5 gap-y-8 md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, i) => (
            <li key={step.titleKey} className="flex flex-col">
              <Reveal delay={i * 0.07} className="flex h-full flex-col">
                <div className="flex items-center gap-3">
                  <GlyphStep index={i + 1} total={STEPS.length} />
                  <step.icon className="size-4.5 text-muted-foreground" aria-hidden />
                </div>
                <h3 className="mt-3 text-base font-bold md:text-lg">{t(step.titleKey)}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t(step.descKey)}</p>
                <div className="mt-4">
                  {i === 0 ? <BuilderFormMock /> : null}
                  {i === 1 ? <SourceChips /> : null}
                  {i === 2 ? <PlaygroundMock /> : null}
                  {i === 3 ? <PublishMock /> : null}
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
        {/* Inline conversion strip (O4 — the hero→comparison stretch carried
            zero conversion points): next/link to /login?mode=signup —
            SPA-navigates like every other CTA on the page (A1-12) while
            rendering a real anchor (deep-linkable, middle-clickable).
            buttonVariants with pill geometry echoing the hero CTAs. */}
        <Reveal className="mt-10 md:mt-12">
          <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border bg-card px-6 py-5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <IconTile icon={FlaskConical} />
              <p className="text-sm font-medium md:text-base">{t("landing.howCtaLine")}</p>
            </div>
            <Link
              href="/login?mode=signup"
              className={cn(buttonVariants({ variant: "default" }), "h-11 shrink-0 rounded-full px-6")}
            >
              {t("landing.ctaStart")}
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
