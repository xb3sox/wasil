"use client";

/* ── Product truth band (ISSUE-127) — replaces persona testimonials ────
   The old section dramatized illustrative quotes; this one shows the
   product's own UI grammar as the evidence: a grounded answer with its
   citation chip, the real takeover state, and the real webhook stream.
   Honesty law: sample data is disclosed (ptNote), no testimonials are
   implied, and every artifact maps to shipped behavior (RAG citations,
   human takeover, WEBHOOK_EVENTS). Visual echo of the hero console —
   hairlines, telemetry type, cite chips — one system page-wide. */

import { BookOpen, Bot, MousePointerClick, UserCheck, Webhook } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Reveal, SECTION_WRAP, SectionHead, TILE_SURFACE } from "./shared";

/* Real webhook grammar (src/lib/types.ts WEBHOOK_EVENTS) — the same lines
   the hero console's ticker streams. Code grammar, locale-invariant. */
const EVENT_LINES = [
  "webhook: lead.created · 200 OK",
  "webhook: conversation.escalated · 200 OK",
  "webhook: appointment.created · 200 OK",
] as const;

function ArtifactHead({ icon: Icon, title }: { icon: typeof Bot; title: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="size-4" aria-hidden />
      </span>
      {/* ISSUE-127 P18: text-base — the grammar floor for section h3s.
          These are tile headings (the features bento runs text-lg, the
          how-it-works steps text-base+); text-sm sank the artifact titles
          below every sibling heading on the page. */}
      <h3 className="text-base font-bold">{title}</h3>
    </div>
  );
}

export function ProductTruth() {
  const { t, lang } = useI18n();
  const isAr = lang === "ar";
  return (
    // Paper band in the page rhythm (night band above is the dark room,
    // comparison below is muted — this stays the quiet paper beat).
    // ISSUE-127 P18: py-16 md:py-24 — the paper tier every paper sibling
    // runs (features above; the band-rhythm law). The old py-14/20 was the
    // page's only off-tier value and read as a thinner beat between the
    // night room above and the muted comparison below.
    <section className="py-16 md:py-24">
      <div className={SECTION_WRAP}>
        {/* No SectionHead sub (ISSUE-127 P9): ptSub repeated the honesty
            note below the grid almost verbatim — ptNote stays because it
            alone discloses the SAMPLE DATA (honesty law). */}
        <SectionHead eyebrow={t("landing.ptEyebrow")} title={t("landing.ptTitle")} />
        {/* ISSUE-127 P18: mt-10 — every centered-SectionHead sibling
            (features, how-it-works, comparison, faq) starts its first
            content row at mt-10; mt-8 was the lone outlier. */}
        <div className="mt-10 grid gap-4 md:gap-6 lg:grid-cols-3">
          {/* ── Artifact 1 — the grounded answer ── transcript grammar
              straight from the console: question, cited answer. */}
          <Reveal variant="scale">
            <article className={cn(TILE_SURFACE, "flex h-full flex-col gap-4 p-6")}>
              <ArtifactHead icon={BookOpen} title={t("landing.ptA1Title")} />
              <div className="flex flex-col gap-2">
                <p dir={isAr ? "rtl" : "ltr"} className="text-sm font-semibold">
                  {t("landing.ptA1Q")}
                </p>
                <div
                  dir={isAr ? "rtl" : "ltr"}
                  className="ms-1 border-s-2 border-primary/30 ps-3 text-sm text-foreground/90"
                >
                  <p className={isAr ? "leading-loose" : "leading-relaxed"}>{t("landing.ptA1A")}</p>
                  <span className="mt-2 flex w-fit items-center gap-1 rounded-md bg-accent px-2 py-1 text-2xs font-semibold text-accent-foreground">
                    <BookOpen className="size-3 shrink-0" aria-hidden />
                    {t("landing.ptA1Cite")}
                  </span>
                </div>
              </div>
            </article>
          </Reveal>

          {/* ── Artifact 2 — the takeover state ── the real control: AI
              pauses, the human replies. The control itself is shown (mock
              of the shipped inbox button — fills the card to its siblings'
              density, VLM round). */}
          <Reveal variant="scale" delay={0.07}>
            <article className={cn(TILE_SURFACE, "flex h-full flex-col gap-4 p-6")}>
              <ArtifactHead icon={UserCheck} title={t("landing.ptA2Title")} />
              {/* The two state pills sit adjacent — the decorative hairline
                  that bridged them is gone (ISSUE-127 P9); the state line
                  below spells the transition. */}
              <div className="flex items-center gap-2.5">
                <span className="flex items-center gap-1.5 rounded-full border bg-muted px-3 py-1.5 text-xs font-semibold text-muted-foreground">
                  <Bot className="size-3.5 shrink-0" aria-hidden />
                  {t("landing.bentoBotTag")}
                </span>
                <span className="flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground">
                  <UserCheck className="size-3.5 shrink-0" aria-hidden />
                  {t("landing.bentoHumanTag")}
                </span>
              </div>
              <div className="flex items-center gap-2.5 rounded-xl border border-success/25 bg-success/10 px-3.5 py-3">
                <span aria-hidden className="size-2 shrink-0 rounded-full bg-success" />
                <p className="text-xs font-bold text-success">{t("landing.ptA2State")}</p>
              </div>
              {/* The takeover control (mock of the real inbox button). */}
              <div aria-hidden className="mt-auto flex items-center justify-between rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-2.5">
                <span className="flex items-center gap-2 text-xs font-bold text-primary">
                  {/* size-3.5 (ISSUE-127 P18): the inline-icon tier every
                      text-xs row here uses (the state pills two rows up;
                      the how-it-works verify line) — size-4 is the text-sm
                      row pair and read one step heavy beside its siblings. */}
                  <MousePointerClick className="size-3.5 shrink-0" aria-hidden />
                  {t("landing.capHandoff")}
                </span>
                <span dir="ltr" className="telemetry text-primary/60">1 CLICK</span>
              </div>
            </article>
          </Reveal>

          {/* ── Artifact 3 — the event stream ── real webhook grammar
              reaching the customer's systems. Body leads, stream pins to
              the card bottom (mt-auto) so all three artifacts bottom-anchor
              their visual — the row's heights settle evenly. */}
          <Reveal variant="scale" delay={0.14}>
            <article className={cn(TILE_SURFACE, "flex h-full flex-col gap-4 p-6")}>
              <ArtifactHead icon={Webhook} title={t("landing.ptA3Title")} />
              <p className={cn("text-sm text-muted-foreground", isAr ? "leading-loose" : "leading-relaxed")}>
                {t("landing.ptA3Body")}
              </p>
              {/* Flattened (ISSUE-127 P9): the stream keeps its muted inset
                  tint but drops its own border — a bordered panel inside the
                  bordered card read as double chrome. */}
              <div
                dir="ltr"
                aria-hidden
                className="mt-auto flex flex-col gap-1.5 rounded-xl bg-muted/40 p-3.5 font-mono text-2xs leading-4 text-muted-foreground"
              >
                {EVENT_LINES.map((line, i) => (
                  <p key={line} className="flex items-baseline gap-2">
                    <span className={cn("shrink-0", i === 0 ? "text-primary" : "text-muted-foreground/50")}>▸</span>
                    <span>{line}</span>
                  </p>
                ))}
              </div>
            </article>
          </Reveal>
        </div>
        {/* Honesty label — adjacent to the grid it governs. */}
        <p className="mt-6 text-center text-xs text-muted-foreground">{t("landing.ptNote")}</p>
      </div>
    </section>
  );
}
