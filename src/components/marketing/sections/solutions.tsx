"use client";

/* ── Solutions by industry — the four storefronts ──────────────────
   Every vertical gets its own identity: a token-tinted industry band
   (chart tokens — theme-defined in both palettes), a watermark glyph, and a
   DISTINCT product mock. The chat-bubble scenario survives ONLY in the
   e-commerce card (the bubble motif stays scarce by law — hero, features
   demo, and this one); real-estate shows a listing card, professional
   services a captured-lead card, appointments a booking confirmation. Each
   card closes with the deterministic outcome the vertical lands.

   Honesty: template tags map to the REAL agent-wizard templates
   (src/lib/agent-templates.ts); mock contents are sample-grade scenarios
   (same class as the old Q/A pairs — no live data, no fabricated results). */

import {
  Building2,
  CalendarCheck,
  Check,
  Clock,
  KeyRound,
  Package,
  Scale,
  ShoppingCart,
  Target,
  TrendingUp,
  User,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { Reveal, SECTION_WRAP, SectionHead, TILE_SURFACE } from "./shared";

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

export function Solutions() {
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
        <div className="mt-10 grid gap-4 sm:grid-cols-2 md:gap-6">
          {SOLUTIONS.map((s, i) => (
            <Reveal key={s.titleKey} delay={i * 0.06} className="h-full">
              <article className={cn(TILE_SURFACE, "relative flex flex-col overflow-hidden p-6")}>
                {/* Watermark glyph — layered depth, theme-safe (foreground at
                    5%), logical bottom-end inset so it mirrors in RTL. */}
                <s.watermark
                  aria-hidden
                  className="pointer-events-none absolute -bottom-3 end-3 size-24 text-foreground opacity-[0.05]"
                />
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
                <h3 className="mt-4 text-lg font-bold">{t(s.titleKey)}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(s.descKey)}</p>

                {/* ── The vertical's own product mock ── */}
                <div className="mt-auto pt-5">
                  {i === 0 ? (
                    /* E-commerce — the one surviving chat scenario
                       (conversation-card grammar; tightened mock scale). */
                    <div className="flex flex-col gap-2">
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
                       book-a-viewing pill (a mock affordance, not a button). */
                    <div className="rounded-xl border bg-background p-3">
                      <p className="text-sm font-bold tabular-nums">{t("landing.solListPrice")}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <Badge variant="outline" className="h-5 px-2 text-2xs">{t("landing.solListRooms")}</Badge>
                        <Badge variant="outline" className="h-5 px-2 text-2xs">{t("landing.solListArea")}</Badge>
                      </div>
                      <span className="mt-2.5 flex h-8 w-fit items-center rounded-full border border-primary/30 bg-primary/10 px-3 text-2xs font-bold text-primary">
                        {t("landing.solListView")}
                      </span>
                    </div>
                  ) : null}
                  {i === 2 ? (
                    /* Professional services — the captured-lead card: persona
                       row + phone chip (dir=ltr run inside RTL copy). */
                    <div className="flex items-center gap-2.5 rounded-xl border bg-background p-3">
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
                  ) : null}
                  {i === 3 ? (
                    /* Appointments — booking confirmation: success icon chip,
                       when + with-whom, confirm state. */
                    <div className="flex items-center gap-3 rounded-xl border bg-background p-3">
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
                  ) : null}
                  <OutcomeChip icon={s.outcomeIcon} labelKey={s.outcomeKey} />
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
