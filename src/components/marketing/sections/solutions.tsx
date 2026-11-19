"use client";

/* ── Solutions by industry — tabbed vertical explorer ──────────────
   REV-B #4 / REV-C R3: the four verticals were a uniform 2×2 card grid
   (~4 viewports of mobile scroll, zero interaction); they now collapse
   into ONE Tabs pattern — a trigger rail (horizontal scroll row < lg,
   240px sidebar ≥ lg) + one large stage. Every vertical keeps its own
   identity: a token-tinted industry band (chart tokens — theme-defined
   in both palettes), a watermark glyph, and a DISTINCT product mock.
   The chat-bubble scenario survives ONLY in the e-commerce tab (the
   bubble motif stays scarce by law — hero, features demo, and this
   one); real-estate shows a listing card, professional services a
   captured-lead card, appointments a booking confirmation. Each stage
   closes with the deterministic outcome the vertical lands + the demo
   CTA (REV-C: the mid-page ask — this replaces the deleted
   how-it-works strip, which left the Solutions→Testimonials stretch
   with zero conversion points).

   Quick-Wins W3-c stage layout: ≥md the stage is a 2-column grid — the
   copy stack (band → title → desc → outcome → CTA) at the inline START,
   the product mock centered in column B with min-h-[220px] so tab
   switches don't jump the stage height. Grid auto-placement follows the
   inline direction, so RTL gets the copy at the inline start natively
   (no order utilities). Mobile keeps the vertical stack with the mock
   LAST (band → title → desc → chip → CTA → mock).

   Honesty: template tags map to the REAL agent-wizard templates
   (src/lib/agent-templates.ts); mock contents are sample-grade scenarios
   (same class as the old Q/A pairs — no live data, no fabricated results). */

import {
  Building2,
  CalendarCheck,
  Check,
  Clock,
  KeyRound,
  MessageCircle,
  Package,
  Scale,
  ShoppingCart,
  Target,
  TrendingUp,
  User,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { openDemoWidget, Reveal, SECTION_WRAP, SectionHead, TILE_SURFACE } from "./shared";

/** Deterministic outcome chip — the visual "result" each vertical lands
 *  (success-tinted, icon-led). */
function OutcomeChip({ icon: Icon, labelKey }: { icon: LucideIcon; labelKey: string }) {
  const { t } = useI18n();
  return (
    <p className="mt-2 flex w-fit items-center gap-1.5 rounded-full border border-success/25 bg-success/10 px-2.5 py-1 text-2xs font-bold text-success">
      <Icon className="size-3 shrink-0" aria-hidden />
      {t(labelKey)}
    </p>
  );
}

const SOLUTIONS: {
  icon: LucideIcon;
  watermark: LucideIcon;
  /** Per-vertical chart token (globals.css defines --chart-1..5 per theme). */
  chartVar: string;
  titleKey: string;
  descKey: string;
  tagKey: string;
  outcomeIcon: LucideIcon;
  outcomeKey: string;
}[] = [
  {
    icon: ShoppingCart,
    watermark: Package,
    chartVar: "--chart-3",
    titleKey: "landing.solEcomTitle",
    descKey: "landing.solEcomDesc",
    tagKey: "landing.solTagEcom",
    outcomeIcon: Target,
    outcomeKey: "landing.solOutEcom",
  },
  {
    icon: Building2,
    watermark: KeyRound,
    chartVar: "--chart-4",
    titleKey: "landing.solRealtorTitle",
    descKey: "landing.solRealtorDesc",
    tagKey: "landing.solTagRealtor",
    outcomeIcon: CalendarCheck,
    outcomeKey: "landing.solOutRealtor",
  },
  {
    icon: Scale,
    watermark: Scale,
    chartVar: "--chart-5",
    titleKey: "landing.solProTitle",
    descKey: "landing.solProDesc",
    tagKey: "landing.solTagPro",
    outcomeIcon: CalendarCheck,
    outcomeKey: "landing.solOutPro",
  },
  {
    icon: CalendarCheck,
    watermark: Clock,
    chartVar: "--chart-2",
    titleKey: "landing.solApptTitle",
    descKey: "landing.solApptDesc",
    tagKey: "landing.solTagAppt",
    outcomeIcon: CalendarCheck,
    outcomeKey: "landing.solOutAppt",
  },
];

export function Solutions({ onAuth }: { onAuth: (intent?: "signup") => void }) {
  const { t } = useI18n();
  return (
    <section
      id="solutions"
      tabIndex={-1}
      className="scroll-mt-24 py-16 md:py-24"
    >
      <div className={SECTION_WRAP}>
        {/* Editorial head — the second head grammar (typographic eyebrow,
            start-aligned), matching the how-it-works rail above. */}
        <SectionHead
          align="start"
          variant="editorial"
          eyebrow={t("landing.solutionsEyebrow")}
          title={t("landing.solutionsTitle")}
        />
        {/* ONE Reveal wraps the whole explorer — the pattern IS the content
            (REV-B #4). Tab switches are user intent, not entrances, so the
            stages never re-reveal (motion law: entrance reveals only). */}
        <Reveal className="mt-10">
          {/* orientation stays "horizontal" (arrow-key semantics match the
              mobile row); the desktop sidebar is a pure CSS re-layout, so
              the inactive stages' [hidden] divs simply never become grid
              items (Tailwind preflight pins display:none). */}
          <Tabs
            defaultValue={SOLUTIONS[0].titleKey}
            className="gap-4 lg:grid lg:grid-cols-[240px_1fr] lg:gap-6"
          >
            {/* Trigger rail — mobile: horizontal scrollable segmented row;
                lg: the 240px sidebar. group-data-horizontal/tabs:h-auto
                (same variant chain as the kit's h-8) lets cn strip the
                32px track height that would clip the 44px touch targets;
                justify-start overrides the kit's justify-center — a CENTERED
                row wider than its overflow-x-auto container pushes the
                first tabs past the unreachable start edge (measured at
                375px: tab 1 at x=-213); lg:items-stretch makes the sidebar
                triggers fill the column (the kit's items-center only
                centers them). */}
            <TabsList className="flex w-full justify-start gap-2 overflow-x-auto pb-1 group-data-horizontal/tabs:h-auto lg:flex-col lg:items-stretch lg:gap-2">
              {SOLUTIONS.map((s) => (
                <TabsTrigger
                  key={s.titleKey}
                  value={s.titleKey}
                  className="min-h-11 gap-3 px-3 py-2 font-semibold lg:justify-start lg:whitespace-normal"
                >
                  <span
                    className="flex size-9 shrink-0 items-center justify-center rounded-lg"
                    style={{
                      background: `color-mix(in oklch, var(${s.chartVar}) 24%, transparent)`,
                      color: `var(${s.chartVar})`,
                    }}
                  >
                    <s.icon className="size-4.5" aria-hidden />
                  </span>
                  {t(s.titleKey)}
                </TabsTrigger>
              ))}
            </TabsList>
            {SOLUTIONS.map((s, i) => (
              <TabsContent
                key={s.titleKey}
                value={s.titleKey}
                className={cn(
                  TILE_SURFACE,
                  "relative flex flex-col overflow-hidden p-6 md:grid md:grid-cols-2 md:items-center md:gap-8 md:p-8",
                )}
              >
                {/* Watermark glyph — layered depth, theme-safe (foreground;
                    bumped 5% → 8%: it was invisible at 5% — REV-B #4),
                    logical bottom-end inset so it mirrors in RTL. */}
                <s.watermark
                  aria-hidden
                  className="pointer-events-none absolute -bottom-3 end-3 size-24 text-foreground opacity-[0.08]"
                />
                {/* ── Column A — the copy stack at the inline start ──
                    (stacked, start-aligned; the button and outcome chip are
                    w-fit so they don't stretch in the flex column). */}
                <div className="flex flex-col">
                  {/* Industry band — the vertical's identity strip: tinted icon
                      chip (chart token via color-mix) + the real template tag. */}
                  <div
                    className="flex h-14 items-center gap-3 rounded-xl px-4"
                    style={{ background: `color-mix(in oklch, var(${s.chartVar}) 14%, transparent)` }}
                  >
                    <span
                      className="flex size-9 shrink-0 items-center justify-center rounded-lg"
                      style={{
                        background: `color-mix(in oklch, var(${s.chartVar}) 24%, transparent)`,
                        color: `var(${s.chartVar})`,
                      }}
                    >
                      <s.icon className="size-4.5" aria-hidden />
                    </span>
                    <Badge variant="outline" className="bg-card/60 font-semibold">
                      {t(s.tagKey)}
                    </Badge>
                  </div>
                  <h3 className="mt-4 text-xl font-bold md:text-2xl">{t(s.titleKey)}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(s.descKey)}</p>
                  <OutcomeChip icon={s.outcomeIcon} labelKey={s.outcomeKey} />
                  {/* Demo CTA — the mid-page ask (REV-C: after the
                      how-it-works strip was deleted, the Solutions→
                      Testimonials stretch carried zero conversion points).
                      Opens the embedded public demo widget; falls back to
                      the sign-up form if it hasn't booted. */}
                  <Button
                    variant="outline"
                    className="mt-5 h-11 w-fit rounded-full px-6 font-bold"
                    onClick={() => openDemoWidget(onAuth)}
                  >
                    <MessageCircle aria-hidden />
                    {t("landing.ctaDemo")}
                  </Button>
                </div>
                {/* ── Column B — the vertical's own product mock, centered.
                    min-h-[220px] stabilizes the stage height across tab
                    switches (all four mock areas render one height). The
                    wrapper stays block below md so mobile mocks keep their
                    natural full-width flow under the stacked copy; ≥md it
                    centers the mock in the column. */}
                <div className="mt-6 min-h-[220px] md:mt-0 md:flex md:items-center md:justify-center">
                  {i === 0 ? (
                    /* E-commerce — the one surviving chat scenario
                       (conversation-card grammar; tightened mock scale). */
                    <div className="flex w-full flex-col gap-2 md:w-auto">
                      <p className="w-fit max-w-[85%] rounded-2xl rounded-ss-sm border bg-card px-3 py-2 text-xs leading-relaxed shadow-sm">
                        {t("landing.solEcomQ")}
                      </p>
                      <p className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-se-sm border border-primary/20 bg-primary/10 px-3 py-2 text-xs leading-relaxed">
                        {t("landing.solEcomA")}
                      </p>
                    </div>
                  ) : null}
                  {i === 1 ? (
                    /* Real estate — listing mini-card: price, spec chips,
                       book-a-viewing pill (a mock affordance, not a button).
                       ISSUE-118: data-bearing mock cards carry the shared
                       sampleCaption disclosure (features/showcase pattern) —
                       conversational mocks stay uncaptioned (self-evident). */
                    <div className="flex w-full flex-col md:w-auto">
                      <div className="w-full rounded-xl border bg-background p-3">
                        <p className="text-sm font-bold tabular-nums">{t("landing.solListPrice")}</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Badge variant="outline" className="h-5 px-2 text-2xs">{t("landing.solListRooms")}</Badge>
                          <Badge variant="outline" className="h-5 px-2 text-2xs">{t("landing.solListArea")}</Badge>
                        </div>
                        <span className="mt-2.5 flex h-8 w-fit items-center rounded-full border border-primary/30 bg-primary/10 px-3 text-2xs font-bold text-primary">
                          {t("landing.solListView")}
                        </span>
                      </div>
                      <p className="mt-1.5 text-center text-2xs text-muted-foreground">{t("landing.sampleCaption")}</p>
                    </div>
                  ) : null}
                  {i === 2 ? (
                    /* Professional services — the captured-lead card: persona
                       row + phone chip (dir=ltr run inside RTL copy). */
                    <div className="flex w-full flex-col md:w-auto">
                      <div className="flex w-full items-center gap-2.5 rounded-xl border bg-background p-3">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                          <User className="size-4" aria-hidden />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold">{t("landing.solLeadName")}</p>
                          <p dir="ltr" className="mt-0.5 w-fit rounded-full border bg-card px-2 py-0.5 text-2xs tabular-nums text-muted-foreground">
                            {t("landing.solLeadPhone")}
                          </p>
                        </div>
                        <TrendingUp className="ms-auto size-4 shrink-0 text-success" aria-hidden />
                      </div>
                      <p className="mt-1.5 text-center text-2xs text-muted-foreground">{t("landing.sampleCaption")}</p>
                    </div>
                  ) : null}
                  {i === 3 ? (
                    /* Appointments — booking confirmation: success icon chip,
                       when + with-whom, confirm state. */
                    <div className="flex w-full flex-col md:w-auto">
                      <div className="flex w-full items-center gap-3 rounded-xl border bg-background p-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-success/15 text-success">
                          <CalendarCheck className="size-4.5" aria-hidden />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold">{t("landing.solApptWhen")}</p>
                          <p className="mt-0.5 text-2xs text-muted-foreground">{t("landing.solApptDoc")}</p>
                        </div>
                        <span className="ms-auto flex size-5 shrink-0 items-center justify-center rounded-full bg-success/15 text-success">
                          <Check className="size-3" aria-hidden />
                        </span>
                      </div>
                      <p className="mt-1.5 text-center text-2xs text-muted-foreground">{t("landing.sampleCaption")}</p>
                    </div>
                  ) : null}
                </div>
              </TabsContent>
            ))}
          </Tabs>
        </Reveal>
      </div>
    </section>
  );
}
