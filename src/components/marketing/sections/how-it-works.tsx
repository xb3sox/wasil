"use client";

/* ── How it works — the build rail with per-step micro-mocks ───────
   ISSUE-108 made this a split layout (4 step cards + one big BuilderMock);
   the audit still read it as "7 tiles, 5 long text runs". Now the steps are
   a CONNECTED RAIL (REV-D): on lg the four steps run in one band with a
   hairline passing behind the numbered chips (their bg-muted padding ring
   masks the line — visible only in the gaps); below lg each step hangs off
   its own inline-start vertical rail (border-s + ps-6) with the chip
   anchored ON the rail. Each step carries a micro-mock of that step's
   actual surface — builder form, boxed source picker, grounded-answer
   verification, site+widget. The mocks are the only boxed surfaces; the
   retired BuilderMock's content is distributed across them (no orphaned
   dict keys). Static by law (ISSUE-089) — mocks and the rail line show,
   never play. */

import {
  BookOpen,
  Bot,
  Check,
  FlaskConical,
  Link2,
  Lock,
  MessageCircle,
  PenLine,
  Rocket,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { GlyphStep, LangPill, Reveal, SECTION_WRAP, SectionHead, SourceChips } from "./shared";

const STEPS: { icon: LucideIcon; titleKey: string; descKey: string }[] = [
  { icon: PenLine, titleKey: "landing.howStep1Title", descKey: "landing.howStep1Desc" },
  { icon: Link2, titleKey: "landing.howStep2Title", descKey: "landing.howStep2Desc" },
  { icon: FlaskConical, titleKey: "landing.howStep3Title", descKey: "landing.howStep3Desc" },
  { icon: Rocket, titleKey: "landing.howStep4Title", descKey: "landing.howStep4Desc" },
];

/** Step 1 micro-mock — the builder form: chrome strip (badge + 4-dot
 *  progress, step 3 active — the wizard's live step) over two fields: one
 *  filled, one FOCUSED (ring + a static 1px caret). Every label resolves
 *  from the howMock* dict keys; field labels sit at text-xs — the REV-B
 *  #3d legibility floor (Arabic micro-copy below 12px reads as noise). */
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
          <p className="text-xs font-medium text-muted-foreground">{t("landing.howMockNameLabel")}</p>
          <p className="mt-0.5 truncate text-xs font-medium">{t("landing.howMockNameValue")}</p>
        </div>
        <div className="rounded-lg border bg-card px-2.5 py-1.5 ring-2 ring-primary/30">
          <p className="text-xs font-medium text-muted-foreground">{t("landing.howMockGoalLabel")}</p>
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

/** Step 2 micro-mock — the knowledge-source picker, BOXED to match the
 *  other step mocks (builder form / browser chrome grammar). The tiny
 *  header reuses the planQSources capability string ("مصادر معرفة" /
 *  "sources") — the real picker's own label; SourceChips itself stays the
 *  shared primitive (the features bento renders it unboxed). */
function SourcesMock() {
  const { t } = useI18n();
  return (
    <div className="rounded-xl border bg-background p-3">
      <p className="text-2xs font-semibold text-muted-foreground">{t("landing.planQSources")}</p>
      <div className="mt-2.5">
        <SourceChips />
      </div>
    </div>
  );
}

/** Step 3 micro-mock — the playground's VALUE, not another bubble pair
 *  (REV-B #3: the page ran 8 chat-bubble exchanges across 7 surfaces — the
 *  grammar must stay scarce). Current-step caption + the bilingual pill
 *  (shared with the features bento), then a grounded-answer verification
 *  row carrying the citation chip (the same chip grammar as the hero's
 *  cite): the OUTCOME of a playground session, shown without restaging the
 *  chat itself. */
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
        <p className="flex items-center gap-1.5 text-xs font-semibold">
          <Check className="size-3.5 shrink-0 text-success" aria-hidden />
          {t("landing.howMockVerify")}
        </p>
        <p className="flex w-fit items-center gap-1 rounded-md bg-accent px-2 py-1 text-2xs font-semibold text-accent-foreground">
          <BookOpen className="size-3 shrink-0 text-primary" aria-hidden />
          {t("landing.chatCite")}
        </p>
      </div>
    </div>
  );
}

/** Step 4 micro-mock — the site + widget: a mini browser (chrome bar with
 *  window dots + a locked URL pill, wireframe content bars) with the widget
 *  launcher pinned at the bottom-end corner; publish-ready state + the
 *  honest WhatsApp sandbox chip below. Arabic micro-copy sits at text-xs
 *  (REV-B #3d floor); the URL pill is a Latin dir=ltr run, so text-2xs is
 *  enough for it. */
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
            className="mx-auto flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-2xs text-muted-foreground"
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
      <p className="flex items-center gap-1.5 rounded-lg border border-success/25 bg-success/10 px-2.5 py-1.5 text-xs font-semibold text-success">
        <Rocket className="size-3 shrink-0" aria-hidden />
        {t("landing.howMockPubState")}
      </p>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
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
    /* Contrast band (docs/archive/DESIGN-DECISIONS.md §1.1): full bg-muted + border-y
       hairlines — REV-B #2: the old /40 tint was imperceptible in light
       mode, so the paper→band→paper alternation read as one long paper run.
       A MAJOR beat in the page rhythm (kept at py-20/28 while neighbors
       tightened). */
    <section
      id="how"
      tabIndex={-1}
      className="scroll-mt-24 border-y border-border/60 bg-muted py-20 md:py-28"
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
        {/* The build rail: four steps, each with its boxed micro-mock.
            md pairs 2×2; lg runs 4-across so the whole mechanism reads in
            one band — and only lg gets the horizontal hairline (a single
            absolute line cannot follow the 2-row md grid). Below lg every
            step hangs off its own inline-start vertical rail instead, so
            the sequence stays connected at every breakpoint. The hairline
            is STATIC — no draw-in (motion law). */}
        <div className="relative mt-10">
          {/* lg hairline — sits 20px from the top (the chip-ring center) and
              runs BEHIND the chips: the li's paint after it, and each chip's
              bg-muted ring (passed at the GlyphStep call site) masks the
              line, so it reads as passing through the gaps between chips. */}
          <span
            aria-hidden
            className="absolute start-5 top-[20px] hidden h-px bg-border lg:block lg:end-[calc(25%-2.1875rem)]"
          />
          <ol className="grid gap-x-5 gap-y-8 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li
                key={step.titleKey}
                className="flex flex-col border-s border-border/60 ps-6 lg:border-s-0 lg:ps-0"
              >
                {/* Chip row — its own Reveal, DIRECT li child: below lg it
                    anchors absolutely onto the rail (-start-4, top-0), and
                    anchoring inside the content Reveal would tie the offset
                    to framer's transient transform (the containing block
                    flips mid-animation and the chip would jump). At lg it
                    returns to flow at the li top, centered on the hairline. */}
                <Reveal
                  delay={i * 0.07}
                  className="max-lg:absolute max-lg:-start-4 max-lg:top-0"
                >
                  <div className="flex items-center gap-3">
                    <GlyphStep index={i + 1} className="rounded-full bg-muted p-1" />
                    <step.icon className="size-4.5 text-muted-foreground" aria-hidden />
                  </div>
                </Reveal>
                {/* mt-12 clears the absolutely-anchored chip below lg;
                    lg:mt-3 tightens under the in-flow chip. -start-4 juts
                    16px into the wrap's own 16px mobile padding — flush
                    with the 375px edge, never past it. */}
                <Reveal delay={i * 0.07} className="flex h-full flex-col">
                  <h3 className="mt-12 text-base font-bold md:text-lg lg:mt-3">{t(step.titleKey)}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t(step.descKey)}</p>
                  <div className="mt-4">
                    {i === 0 ? <BuilderFormMock /> : null}
                    {i === 1 ? <SourcesMock /> : null}
                    {i === 2 ? <PlaygroundMock /> : null}
                    {i === 3 ? <PublishMock /> : null}
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
