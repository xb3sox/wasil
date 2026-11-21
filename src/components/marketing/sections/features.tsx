"use client";

/* ── Features / differentiators — the "Working Surfaces" bento ──────
   Every tile demonstrates instead of describes: the outcomes tile carries a
   conversion funnel, the Arabic tile a live language pill + a bilingual
   reply specimen, no-code a source-chips picker, guardrails a permission
   switchboard, teamwork a handoff strip, transparency a usage gauge. Titles
   only (REV-D copy cut the descriptions) — every visual anchors to the tile
   bottom (mt-auto) so the six titles read as one aligned row across the
   weave. Static by law (ISSUE-089 — Reveal entrances only; the hero chat
   owns the motion). */

import {
  ArrowLeftRight,
  BarChart3,
  CalendarCheck,
  Contact,
  Headphones,
  Languages,
  Megaphone,
  MessageSquare,
  Receipt,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { fmtNumber } from "@/lib/format";
import { IconTile, LangPill, Reveal, SECTION_WRAP, SectionHead, SourceChips, TILE_SURFACE } from "./shared";

// Show-tile surface for the two "show, don't tell" tiles (outcomes funnel +
// bilingual demo): the rare .feature-ring decoration (docs/archive/
// DESIGN-DECISIONS.md §1.1 —
// hero-adjacent showcase tiles only; 2 of 6 tiles here keeps it rare). The
// utility paints its own 1px transparent border + card fill via `background`,
// so TILE_SURFACE's `border bg-card` pair must NOT be layered on top of it.
const SHOW_TILE = "h-full rounded-2xl feature-ring";

/** Conversion funnel — the outcome tile's visual. Sample-grade figures (the
 *  honesty caption renders under the funnel; values mirror the retired chart's
 *  128/34/12 so nothing new is being asserted). Bars grow from the inline
 *  start at decreasing widths — the shape IS the "every conversation ends in
 *  a result" story, direction-safe in both RTL and LTR. */
const FUNNEL: {
  icon: LucideIcon;
  value: number;
  labelKey: string;
  width: string;
  fill: string;
}[] = [
  {
    icon: MessageSquare,
    value: 128,
    labelKey: "landing.metricConvos",
    width: "100%",
    fill: "color-mix(in oklch, var(--primary) 22%, transparent)",
  },
  {
    icon: Target,
    value: 34,
    labelKey: "landing.metricLeads",
    width: "58%",
    fill: "color-mix(in oklch, var(--primary) 48%, transparent)",
  },
  {
    icon: CalendarCheck,
    value: 12,
    labelKey: "landing.metricAppts",
    width: "34%",
    fill: "var(--primary)",
  },
];

/** Permission switchboard rows — the guardrails tile's visual. The OFF row
 *  (marketing messages) is the honesty story: the product does not do it. */
const PERMS: { icon: LucideIcon; key: string; on: boolean }[] = [
  { icon: CalendarCheck, key: "landing.bentoPermAppts", on: true },
  { icon: Contact, key: "landing.bentoPermLead", on: true },
  { icon: Megaphone, key: "landing.bentoPermMktg", on: false },
];

/** Pure-CSS toggle — decorative (role="img" on the panel), static, and
 *  mirror-safe: the knob slides toward the inline end via translate-x with
 *  an rtl: mirror (physical translate, logical intent). */
function PermSwitch({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-5 w-9 shrink-0 items-center rounded-full px-0.5",
        on ? "bg-primary" : "border bg-muted",
      )}
    >
      <span
        className={cn(
          "size-4 rounded-full bg-background shadow-sm",
          on && "translate-x-4 rtl:-translate-x-4",
        )}
      />
    </span>
  );
}

export function Features() {
  const { t, lang } = useI18n();
  return (
    <section
      id="features"
      tabIndex={-1}
      className="scroll-mt-24 py-16 md:py-24"
    >
      <div className={SECTION_WRAP}>
        <SectionHead
          eyebrow={t("landing.featuresEyebrow")}
          title={t("landing.featuresTitle")}
        />
        {/* Woven bento: lg rows pair 2+1 / 1+2 / 1+2 so every lg row stays
            gap-free and the mixed spans break card-grid monotony without
            inventing new section shapes; md (2 cols) resolves to complete
            [2][1+1][2][1+1] rows — wide tiles span lg-only where needed
            (REV-B #1: a md-wide Transparency tile left a hole beside
            Teamwork). The two feature-ring show tiles (outcomes + Arabic
            intelligence) lead; the four demonstrative tiles follow. */}
        <div className="mt-10 grid gap-4 md:grid-cols-2 md:gap-6 lg:grid-cols-3">
          {/* ── Outcomes (wide, show tile) ── */}
          <Reveal className="md:col-span-2">
            <article className={cn(SHOW_TILE, "flex flex-col p-6")}>
              <IconTile icon={Target} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature2Title")}</h3>
              {/* Funnel — SR text mirrors the visuals for screen readers
                  (same figures, same honesty captions). */}
              <div className="mt-auto rounded-xl border border-border/70 bg-muted/30 p-4 pt-5">
                <span className="sr-only">
                  {`${t("landing.metricConvos")}: ${fmtNumber(128, lang)} · ${t("landing.metricLeads")}: ${fmtNumber(34, lang)} · ${t("landing.metricAppts")}: ${fmtNumber(12, lang)} · ${t("landing.chartLast7")} · ${t("landing.sampleCaption")}`}
                </span>
                <div className="flex flex-col gap-2.5" aria-hidden="true">
                  {FUNNEL.map((tier) => (
                    <div key={tier.labelKey} className="flex items-center gap-3">
                      <div className="h-9 flex-1 overflow-hidden rounded-lg bg-muted/60">
                        <div
                          className="h-full rounded-lg animate-in-up"
                          style={{ width: tier.width, background: tier.fill }}
                        />
                      </div>
                      <span className="flex shrink-0 items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs font-semibold">
                        <tier.icon className="size-3.5 text-primary" aria-hidden />
                        <span className="tabular-nums">{fmtNumber(tier.value, lang)}</span>
                        <span className="text-muted-foreground">{t(tier.labelKey)}</span>
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-end text-xs font-medium text-foreground/60">
                  {t("landing.chartLast7")} · {t("landing.sampleCaption")}
                </p>
              </div>
            </article>
          </Reveal>

          {/* ── Arabic intelligence (show tile) ── */}
          <Reveal delay={0.07}>
            <article className={cn(SHOW_TILE, "flex flex-col p-6")}>
              <IconTile icon={Languages} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature1Title")}</h3>
              {/* The bilingual toggle as a control the visitor recognizes —
                  static segmented pill (shared with the how-it-works rail).
                  The pill + specimen anchor to the tile bottom with the
                  other tiles' visuals (mt-auto). */}
              <div className="mt-auto pt-5">
                <LangPill />
              </div>
              {/* BILINGUAL SPECIMEN (REV-D): one order confirmed twice — the
                  EN reply card at the logical START, the AR reply card
                  (primary-tinted) at the logical END; stacked on phones,
                  side-by-side from sm. Both replies and both tag chips are
                  LOCALE-INVARIANT dict values (the same sentences in the ar
                  and en trees by design — the specimen demonstrates the
                  language pair, not the visitor's locale); each card carries
                  its own dir guard so the Arabic reads RTL and the English
                  LTR inside either page locale. */}
              <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                <div dir="ltr" className="rounded-xl border p-3 text-start">
                  <span className="text-3xs font-mono uppercase tracking-wide text-foreground/60">
                    {t("landing.specTagEn")}
                  </span>
                  <p className="mt-1 text-sm leading-relaxed">{t("landing.bentoEnReply")}</p>
                </div>
                <div dir="rtl" className="rounded-xl bg-primary/10 p-3">
                  <span className="text-3xs font-mono uppercase tracking-wide text-foreground/60">
                    {t("landing.specTagAr")}
                  </span>
                  <p className="mt-1 text-sm leading-relaxed">{t("landing.bentoArReply")}</p>
                </div>
              </div>
            </article>
          </Reveal>

          {/* ── No-code setup ── the embed mock: source picker chips, then
              the one-line script tag the customer actually pastes (the real
              deploy step — widget.js on any site). Fills the tile to its
              siblings' density (VLM audit: chips alone read empty). */}
          <Reveal delay={0.05}>
            <article className={cn(TILE_SURFACE, "flex flex-col p-6")}>
              <IconTile icon={Wand2} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature3Title")}</h3>
              <div className="mt-auto flex flex-col gap-3 pt-5">
                <SourceChips />
                <div dir="ltr" className="flex flex-col gap-1.5">
                  <div className="overflow-x-auto rounded-xl border bg-muted/40 px-3.5 py-2.5 font-mono text-2xs leading-5 text-muted-foreground">
                    <span className="text-primary/70">&lt;script</span> src="/widget.js" data-agent="…" defer
                    <span className="text-primary/70">&gt;&lt;/script&gt;</span>
                  </div>
                  <p className="px-1 text-2xs font-medium text-foreground/60">{t("landing.bentoEmbedCaption")}</p>
                </div>
              </div>
            </article>
          </Reveal>

          {/* ── Guardrails (wide) ── */}
          <Reveal delay={0.07} className="md:col-span-2">
            <article className={cn(TILE_SURFACE, "flex flex-col p-6")}>
              <IconTile icon={ShieldCheck} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature4Title")}</h3>
              {/* Permission switchboard — a settings surface the customer
                  recognizes: rows, hairlines, and two ON states plus the
                  honest OFF (no marketing messages). Anchored bottom. */}
              <div
                role="img"
                aria-label={t("landing.bentoPermAria")}
                className="mt-auto grid gap-2 pt-5 sm:grid-cols-1"
              >
                {PERMS.map((p) => (
                  <div
                    key={p.key}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border bg-background px-3.5 py-2.5",
                      !p.on && "opacity-75",
                    )}
                  >
                    <p.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <p className="flex-1 truncate text-xs font-medium">{t(p.key)}</p>
                    <PermSwitch on={p.on} />
                  </div>
                ))}
              </div>
            </article>
          </Reveal>

          {/* ── Teamwork ── */}
          <Reveal delay={0.05}>
            <article className={cn(TILE_SURFACE, "flex flex-col p-6")}>
              <IconTile icon={Users} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature5Title")}</h3>
              {/* Handoff strip: AI avatar → dashed connector with a swap node
                  → teammate avatar, plus the paused pill. Mirror-safe (the
                  connector is symmetric dash-node-dash). */}
              <div className="mt-auto flex flex-col gap-3 pt-5">
                <div className="flex items-center gap-3">
                  <div className="flex flex-col items-center gap-1.5">
                    <span className="flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                      <Sparkles className="size-4.5" aria-hidden />
                    </span>
                    <span className="text-2xs font-bold">{t("landing.bentoBotTag")}</span>
                  </div>
                  <div className="flex flex-1 items-center" aria-hidden>
                    <span className="h-px flex-1 border-t-2 border-dashed border-border" />
                    <span className="mx-1 flex size-6 items-center justify-center rounded-full border bg-card">
                      <ArrowLeftRight className="size-3 text-muted-foreground" />
                    </span>
                    <span className="h-px flex-1 border-t-2 border-dashed border-border" />
                  </div>
                  <div className="flex flex-col items-center gap-1.5">
                    <span className="flex size-10 items-center justify-center rounded-full bg-warning/15 text-warning">
                      <Headphones className="size-4.5" aria-hidden />
                    </span>
                    <span className="text-2xs font-bold">{t("landing.bentoHumanTag")}</span>
                  </div>
                </div>
                <p className="mx-auto flex w-fit items-center gap-1.5 rounded-full bg-warning/10 px-3 py-1 text-2xs font-semibold text-warning">
                  <span className="size-1.5 rounded-full bg-warning" aria-hidden />
                  {t("landing.bentoPaused")}
                </p>
              </div>
            </article>
          </Reveal>

          {/* ── Transparency (wide at lg only — REV-B #1: the md-wide span
                  left an empty cell beside Teamwork on the 2-col md grid;
                  lg keeps the 1+2 weave) ── */}
          <Reveal delay={0.07} className="lg:col-span-2">
            <article className={cn(TILE_SURFACE, "flex flex-col p-6")}>
              <IconTile icon={BarChart3} />
              <h3 className="mt-4 text-lg font-bold">{t("landing.feature6Title")}</h3>
              {/* Usage gauge — semicircle arc at 64% of the GROWTH message
                  quota (sample-labeled). SVG reads identically in RTL (never
                  mirrored); tokens drive both strokes. Anchored bottom. */}
              <div className="mt-auto grid items-center gap-5 rounded-xl border border-border/70 bg-muted/30 p-4 pt-5 sm:grid-cols-[auto_1fr]">
                <span className="sr-only">
                  {`${t("landing.bentoUsageLabel")}: ${fmtNumber(3180, lang)} ${t("landing.bentoUsageOf", { n: fmtNumber(5000, lang) })} · ${t("landing.sampleCaption")}`}
                </span>
                <div className="relative mx-auto" aria-hidden="true">
                  <svg viewBox="0 0 120 64" className="w-32" focusable="false">
                    <path
                      d="M 10 58 A 50 50 0 0 1 110 58"
                      fill="none"
                      stroke="var(--border)"
                      strokeWidth="10"
                      strokeLinecap="round"
                    />
                    <path
                      d="M 10 58 A 50 50 0 0 1 81.3 12.8"
                      fill="none"
                      stroke="var(--primary)"
                      strokeWidth="10"
                      strokeLinecap="round"
                    />
                  </svg>
                  <p className="absolute inset-x-0 bottom-0 text-center text-lg font-bold tabular-nums">
                    {fmtNumber(3180, lang)}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">{t("landing.bentoUsageLabel")}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold">
                    <TrendingUp className="size-3.5 text-success" aria-hidden />
                    <span className="tabular-nums">
                      {t("landing.bentoUsageOf", { n: fmtNumber(5000, lang) })}
                    </span>
                  </p>
                  <span className="mt-3 flex w-fit items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-2xs font-semibold">
                    <Receipt className="size-3.5 text-primary" aria-hidden />
                    {t("landing.bentoBillChip")}
                  </span>
                  <p className="mt-2 text-2xs font-medium text-foreground/60">{t("landing.sampleCaption")}</p>
                </div>
              </div>
            </article>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
