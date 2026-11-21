"use client";

/* ── How it works — the build rail + the tour frame (P10 film) ──────
   ISSUE-108 made this a split layout; REV-D connected the steps into
   a RAIL: on lg the four steps run in one band with a hairline passing
   behind the numbered chips (their bg-muted padding ring masks the
   line — visible only in the gaps); below lg the sequence stays
   connected by ONE continuous inline-start vertical rail on the
   container (a single line through all four steps — the old per-li
   border-s fragments read as broken at every gap, VLM), with each
   chip anchored ON the rail; md–lg (2×2) keeps the per-cell rails.
   ISSUE-127 P9 retired the mocks' own wayfinding chrome (badge + step
   counters).
   ISSUE-127 P10 (the film program): the four per-step micro-mocks are
   consolidated into ONE auto-playing tour frame below the rail — the
   section's single film surface (four boxes become one frame; the rail
   is text-only now). The chapters carry the retired mocks' inner
   content verbatim — real product grammar, including the WhatsApp
   sandbox line + muted dot (honesty law).
   Static by law (ISSUE-089), amended by the P10 film program: the tour
   frame is the section's ONE sanctioned motion — a quiet CHAPTER_MS
   loop, in-view gated (IntersectionObserver ~25%), pausable (WCAG
   2.2.2), and fully static under prefers-reduced-motion (a contact
   sheet). The rail itself stays static; hovering a rail step holds the
   matching chapter in the frame (hover-hold linkage, the same pattern
   as showcase / night-band). */

import * as React from "react";
import { useReducedMotion } from "framer-motion";
import {
  BookOpen,
  Check,
  Lock,
  MessageCircle,
  Pause,
  Play,
  Rocket,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { GlyphStep, LangPill, Reveal, SECTION_WRAP, SectionHead, SourceChips } from "./shared";

const STEPS: { titleKey: string; descKey: string }[] = [
  { titleKey: "landing.howStep1Title", descKey: "landing.howStep1Desc" },
  { titleKey: "landing.howStep2Title", descKey: "landing.howStep2Desc" },
  { titleKey: "landing.howStep3Title", descKey: "landing.howStep3Desc" },
  { titleKey: "landing.howStep4Title", descKey: "landing.howStep4Desc" },
];

/* One chapter every 2.8s — a quiet loop, not a slideshow rush. */
const CHAPTER_MS = 2800;

/** Chapter 1 — the builder form: two fields, one filled and one FOCUSED
 *  (ring + a static 1px caret). P10 refactor: the old mock's boxed chrome
 *  (rounded-xl border bg-background wrapper) is stripped — the tour frame
 *  is the box now — while the field rows, labels, and caret stay exactly
 *  as they were (real product grammar). Field labels sit at text-xs —
 *  the REV-B #3d legibility floor (Arabic micro-copy below 12px reads
 *  as noise). */
function BuilderChapter() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-lg border bg-card px-3 py-2.5">
        <p className="text-xs font-medium text-muted-foreground">{t("landing.howMockNameLabel")}</p>
        <p className="mt-1 truncate text-xs font-medium">{t("landing.howMockNameValue")}</p>
      </div>
      <div className="rounded-lg border bg-card px-3 py-2.5 ring-2 ring-primary/30">
        <p className="text-xs font-medium text-muted-foreground">{t("landing.howMockGoalLabel")}</p>
        <p className="mt-1 flex items-center gap-1 text-xs font-medium">
          {t("landing.howMockGoalValue")}
          {/* Static caret — a focus affordance without motion. */}
          <span aria-hidden className="inline-block h-3.5 w-px self-stretch bg-primary" />
        </p>
      </div>
    </div>
  );
}

/** Chapter 2 — the knowledge-source picker. P10 refactor: the boxed
 *  chrome is stripped (the frame is the box); the tiny header keeps the
 *  planQSources capability string ("مصادر معرفة" / "sources") — the real
 *  picker's own label — and SourceChips stays the shared primitive (the
 *  features bento renders it unboxed). */
function SourcesChapter() {
  const { t } = useI18n();
  return (
    <div>
      <p className="text-2xs font-semibold text-muted-foreground">{t("landing.planQSources")}</p>
      <div className="mt-2.5">
        <SourceChips />
      </div>
    </div>
  );
}

/** Chapter 3 — the playground's VALUE, not another bubble pair (REV-B
 *  #3: chat-bubble grammar stays scarce). The bilingual pill (shared
 *  with the features bento), then a grounded-answer verification row
 *  carrying the citation chip (the same chip grammar as the hero's
 *  cite): the OUTCOME of a playground session. P10 refactor: the old
 *  primary-tinted box wrapper went with the rest of the chrome; the
 *  contents are untouched. */
function PlaygroundChapter() {
  const { t } = useI18n();
  return (
    <div>
      <LangPill />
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

/** Chapter 4 — the site + widget: a mini browser (chrome bar with a
 *  locked URL pill, wireframe content bars) with the widget launcher
 *  pinned at the bottom-end corner; publish-ready state below. Polish
 *  pass: the honest WhatsApp sandbox line moved INSIDE the browser, into
 *  the band the pb-8 launcher reservation used to leave empty — it is the
 *  widget launcher's own status, so the browser footer is its product-true
 *  slot, and the chapter (the tallest one, which sizes the whole tour
 *  frame's fixed cell) drops ~50px: every other chapter's centered
 *  letterboxing tightens with it (VLM: the old cell read as a dead zone
 *  above short chapters). String, icon, and muted dot stay verbatim
 *  (honesty law); Arabic keeps text-xs (REV-B #3d floor); the URL pill is
 *  a Latin dir=ltr run, so text-2xs is enough for it. */
function PublishChapter() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-2">
      <div className="relative overflow-hidden rounded-xl border bg-background">
        <div className="flex items-center border-b border-border/60 bg-muted/40 px-3 py-2">
          <span
            dir="ltr"
            className="mx-auto flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-2xs text-muted-foreground"
          >
            <Lock className="size-2.5 shrink-0" aria-hidden />
            {t("landing.heroUrlPill")}
          </span>
        </div>
        <div className="flex flex-col gap-2 p-3 pb-1" aria-hidden>
          <span className="h-2 w-2/3 rounded bg-muted" />
          <span className="h-2 w-1/2 rounded bg-muted" />
        </div>
        {/* Sandbox status — the launcher's own line, in the browser footer
            band; pe-12 clears the pinned launcher (40px + breathing). */}
        <p className="flex items-center gap-1.5 px-3 pb-2.5 pe-12 text-xs text-muted-foreground">
          <MessageCircle className="size-3 shrink-0 text-primary" aria-hidden />
          {t("landing.floatWhatsapp")}
          {/* Muted dot — sandbox state, never success green (honesty law). */}
          <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground/60" aria-hidden />
        </p>
        {/* Widget launcher — pinned with logical end inset over the footer
            band. Flat by law. */}
        <span
          aria-hidden
          className="absolute bottom-2 end-2 flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground"
        >
          <MessageCircle className="size-4" />
        </span>
      </div>
      <p className="flex items-center gap-1.5 rounded-lg border border-success/25 bg-success/10 px-2.5 py-1.5 text-xs font-semibold text-success">
        <Rocket className="size-3 shrink-0" aria-hidden />
        {t("landing.howMockPubState")}
      </p>
    </div>
  );
}

/* The film's four chapters, in rail order (step 1 → 4). */
const CHAPTERS: { key: string; Comp: React.ComponentType }[] = [
  { key: "builder", Comp: BuilderChapter },
  { key: "sources", Comp: SourcesChapter },
  { key: "playground", Comp: PlaygroundChapter },
  { key: "publish", Comp: PublishChapter },
];

/* ── The tour frame (ISSUE-127 P10) — the section's single film surface.
   One instrument frame (the hero console's `.instrument` family): a
   header row of 4 progress segments + a mono chapter counter + the
   active step's title (polish pass — maps the film back to the rail)
   + the pause control (hero-console grammar, WCAG 2.2.2), and a
   cross-fade stack — ALL four chapters occupy the same grid cell
   (col-start-1 row-start-1), so the frame is sized by the TALLEST
   chapter from first paint: zero CLS, nothing can clip, both locales
   safe. The loop advances one chapter per CHAPTER_MS, ONLY while the
   frame is in view (~25% IntersectionObserver), unpaused, and not
   reduced-motion; a hovered rail step holds its chapter (the `hold`
   prop) and mouse-leave resumes from it. Under prefers-reduced-motion
   the frame is a static contact sheet: no chrome controls, no
   stacking — the four chapters in flow, all visible. */
function TourFilm({ hold }: { hold: number | null }) {
  const { t } = useI18n();
  const reduce = useReducedMotion();

  // Hydration-safe reduced-motion switch (the hero console's settle-guard
  // pattern): framer's useReducedMotion can resolve on the FIRST client
  // render while the server rendered with false — branching the layout on
  // it directly would mismatch. So the server render and the first client
  // render BOTH emit the animated layout (identical bytes); the static
  // contact-sheet flip happens one commit later, here.
  const [staticSheet, setStaticSheet] = React.useState(false);
  React.useEffect(() => {
    if (reduce) setStaticSheet(true);
  }, [reduce]);

  const [active, setActive] = React.useState(0);
  const [paused, setPaused] = React.useState(false);
  const [inView, setInView] = React.useState(false);
  const frameRef = React.useRef<HTMLDivElement | null>(null);

  // In-view gating: timers run only while the frame is actually on
  // screen; off-screen the current chapter simply holds.
  React.useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true); // ancient browser — run the film ungated
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setInView(entry.isIntersecting);
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // The loop — one chapter per CHAPTER_MS. `active` in the dep array is
  // what re-arms the timer: each advance changes `active`, the effect
  // re-runs, and the next chapter's countdown starts (without it the loop
  // advanced exactly once per dep change — caught in orchestrator
  // verification). Every dep change (pause, hold, view flip, static
  // switch, advance) clears the pending timer, so no advance can outlive
  // its cause; unpause/mouse-leave resume from the current chapter, not
  // from the top.
  React.useEffect(() => {
    if (staticSheet || paused || hold !== null || !inView) return;
    const id = window.setTimeout(() => {
      setActive((a) => (a + 1) % CHAPTERS.length);
    }, CHAPTER_MS);
    return () => window.clearTimeout(id);
  }, [staticSheet, paused, hold, inView, active]);

  // Hover-hold commits the held chapter into the loop position so that
  // mouse-leave resumes FROM the held chapter (no snap-back to wherever
  // the loop was when the hover started). Ignored while paused — the
  // pause wins.
  React.useEffect(() => {
    if (hold !== null && !paused && !staticSheet) setActive(hold);
  }, [hold, paused, staticSheet]);

  // The displayed chapter: the held one while a rail step is hovered (and
  // the film is playing); otherwise the loop position.
  const shown = hold !== null && !paused && !staticSheet ? hold : active;

  return (
    <div
      ref={frameRef}
      role="region"
      aria-label={t("landing.howFilmAria")}
      className="instrument relative mx-auto mt-10 w-full max-w-md overflow-hidden rounded-xl lg:max-w-lg"
    >
      {staticSheet ? (
        /* Static contact sheet (reduced motion): the frame without its
           chrome — the four chapters stacked in flow, all visible. */
        <div className="flex flex-col gap-4 p-4 sm:p-5">
          {CHAPTERS.map(({ key, Comp }) => (
            <Comp key={key} />
          ))}
        </div>
      ) : (
        <>
          {/* Header — segments + mono counter + pause, mirroring the hero
              console's telemetry bar. The segments are the only progress
              affordance; the counter is the readable one (dir=ltr,
              tabular). Polish pass: the ACTIVE STEP TITLE rides beside the
              counter (hidden below sm — there the 1-col rail already sits
              directly above the frame), naming the chapter the film is on:
              the counter alone read as a second, competing progress system
              with no visible mapping back to the rail (4 VLM rounds). It
              swaps with the chapter state like the counter does — part of
              the film, not new motion. text-xs keeps Arabic above the
              REV-B #3d micro-copy floor; truncate guards the longest EN
              title at the sm cap. */}
          <div className="flex items-center gap-3 border-b bg-muted/40 px-4 py-2.5">
            <div aria-hidden className="flex max-w-24 flex-1 items-center gap-2">
              {CHAPTERS.map(({ key }, i) => (
                <span
                  key={key}
                  className={cn("h-1 flex-1 rounded-full", i <= shown ? "bg-primary" : "bg-border")}
                />
              ))}
            </div>
            <span dir="ltr" className="telemetry text-muted-foreground">
              {String(shown + 1).padStart(2, "0")}/{String(CHAPTERS.length).padStart(2, "0")}
            </span>
            <p className="hidden min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground sm:block">
              {t(STEPS[shown].titleKey)}
            </p>
            <button
              type="button"
              aria-pressed={paused}
              aria-label={paused ? t("landing.consolePlayA11y") : t("landing.consolePauseA11y")}
              onClick={() => setPaused((p) => !p)}
              className="ms-auto flex size-7 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {paused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
            </button>
          </div>
          {/* Cross-fade stack — every chapter renders in the same grid
              cell; inactive ones fade out and drop from the a11y tree
              (invisible). The frame's height never changes (tallest
              chapter from first paint), so the fade is opacity-only;
              items-center balances the shorter chapters inside the
              chapter-4-sized cell (VLM: top-aligned read as dead space
              below — a film frame centers its slide). */}
          <div className="grid items-center p-4 sm:p-5">
            {CHAPTERS.map(({ key, Comp }, i) => (
              <div
                key={key}
                className={cn(
                  "col-start-1 row-start-1 transition-opacity duration-300 ease-out",
                  i === shown ? "opacity-100" : "pointer-events-none invisible opacity-0",
                )}
              >
                <Comp />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function HowItWorks() {
  const { t } = useI18n();
  // Hover-hold linkage (P10; the showcase / night-band pattern): hovering
  // a rail step steers the tour frame to that chapter and holds it;
  // mouse-leave resumes the loop. Hover-only on purpose — the steps are
  // informational, not operable, so no tabIndex (a focus stop would
  // advertise a false affordance that does nothing on Enter). The frame
  // ignores the hold while paused (the pause wins).
  const [hold, setHold] = React.useState<number | null>(null);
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
          eyebrow={t("landing.howEyebrow")}
          title={t("landing.howTitle")}
        />
        {/* The build rail: four TEXT-ONLY steps (the micro-mocks moved
            into the tour frame below — P10). md pairs 2×2; lg runs
            4-across so the whole mechanism reads in one band — and only
            lg gets the horizontal hairline (a single absolute line cannot
            follow the 2-row md grid). Below md every step hangs off ONE
            continuous inline-start rail on this container instead, so
            the sequence stays connected at every breakpoint (the
            per-li borders it replaced broke at every grid gap). Both
            hairlines are STATIC — no draw-in (motion law). Hovering a
            step holds its chapter in the tour frame (P10 linkage). */}
        <div className="relative mt-10">
          {/* Below-md vertical rail — ONE continuous line (was: per-li
              border-s, which fragmented at every gap-y). Geometry: the
              chip anchor sits at -start-4 and the chip is 40px wide
              (size-8 + p-1 ring), so its center lands 4px (start-1) from
              the li's start edge — the line runs dead through every
              chip center, masked by each chip's bg-muted ring. It starts
              at chip 1's vertical center (top-[20px]) and runs to the
              bottom of the last step's description. Only below md: the
              md 2×2 grid keeps its per-cell rails, lg gets the
              horizontal hairline below. */}
          <span
            aria-hidden
            className="absolute bottom-0 start-1 top-[20px] hidden w-px bg-border max-md:block"
          />
          {/* lg hairline — sits 20px from the top (the chip-ring center) and
              runs BEHIND the chips: the li's paint after it, and each chip's
              bg-muted ring (passed at the GlyphStep call site) masks the
              line, so it reads as passing through the gaps between chips. */}
          <span
            aria-hidden
            className="absolute start-5 top-[20px] hidden h-px bg-border lg:block lg:end-[calc(25%-2.1875rem)]"
          />
          <ol className="grid gap-x-5 gap-y-6 md:grid-cols-2 md:gap-y-8 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li
                key={step.titleKey}
                onMouseEnter={() => setHold(i)}
                onMouseLeave={() => setHold(null)}
                className="relative flex flex-col ps-6 md:border-s md:border-border/60 lg:border-s-0 lg:ps-0"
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
                  {/* Chip only (P10 VLM pass ×2): the step ICON beside the
                      numbered chip read as a redundant second glyph — the
                      number carries the sequence, the title carries the
                      meaning. */}
                  <GlyphStep index={i + 1} className="rounded-full bg-muted p-1" />
                </Reveal>
                {/* mt-12 clears the absolutely-anchored chip below lg;
                    lg:mt-3 tightens under the in-flow chip. The chip anchor
                    (-start-4) juts 16px into the wrap's own 16px mobile
                    padding — flush with the 375px edge, never past it. */}
                <Reveal delay={i * 0.07}>
                  <h3 className="mt-12 text-base font-bold md:text-lg lg:mt-3">{t(step.titleKey)}</h3>
                  {/* text-balance — 4-across columns are narrow enough that
                      plain wrap left one-word orphans ("…guided steps.");
                      balance evens the two lines (Arabic included). */}
                  <p className="mt-1.5 text-balance text-sm leading-relaxed text-muted-foreground">{t(step.descKey)}</p>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
        {/* The tour frame — the section's single film surface (P10). */}
        <TourFilm hold={hold} />
      </div>
    </section>
  );
}
