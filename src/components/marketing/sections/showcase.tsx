"use client";

/* ── Showcase / integrations — the channels band (editorial break) ──

   Design: start column = editorial head + Item-kit channel rows (compact
   one-line rows, NOT prose paragraphs — REV-D); end column = a two-surface
   product mock (flat website-widget card + flat API fragment below — P8
   removed the WhatsApp back layer; the WA row carries that channel). The
   rows' icon-chip tints map 1:1 to the mock surfaces they feed
   (widget=primary, WA=primary/10, API=muted/60) so the two columns read
   as one system.
   Row→mock linkage (ISSUE-127 P9): hovering the widget or API row puts a
   brief ring+shadow emphasis on its surface (~200ms ease-out, no glow, no
   scale); hovering the WhatsApp row dims the whole mock to ~60% — the
   honest "not live yet" gesture (WA has had no live surface here since
   P8 removed its layer). Hover-only on purpose: the rows are
   informational, not operable, so tabIndex would fake an affordance that
   does nothing on Enter.
   REV-C R4: this section is now purely channels — the security chips moved
   down to the pricing flank, where they answer the price objection at its
   peak.
   Honesty law (docs/CONSTITUTION.md A11): showRow2Desc keeps the WhatsApp sandbox
   disclosure verbatim (and its LED stays muted, never green), the widget
   answer carries the citation chip, the API fragment shows only
   real endpoint/event shapes (no secrets), and no metrics/uptime/traction
   numbers appear anywhere. */

import * as React from "react";
import {
  BookOpen,
  Braces,
  Globe,
  MessageCircle,
  SendHorizontal,
  type LucideIcon,
} from "lucide-react";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { Reveal, SECTION_WRAP, SectionHead } from "./shared";

// Channel rows — titles reuse the capability dict keys (capWidget/capApi)
// absorbed from the capabilities band; row 2's description is the pinned
// sandbox disclosure and must render verbatim. chipClass tints each row's
// ItemMedia chip to match its layer on the right (widget=primary,
// WA=primary/10, API=muted/60); status picks the trailing LED: widget =
// live (success), WA = sandbox (muted). The API row carries NO end marker
// (P9): its leading Braces icon already codes it as the code channel, and
// a second {} glyph at the row end read as duplication — statuses are
// runtime states, and a documented API has none.
const CHANNEL_ROWS: {
  icon: LucideIcon;
  titleKey: string;
  descKey: string;
  chipClass: string;
  status: "live" | "sandbox" | "none";
}[] = [
  { icon: Globe, titleKey: "landing.capWidget", descKey: "landing.showRow1Desc", chipClass: "bg-primary text-primary-foreground", status: "live" },
  { icon: MessageCircle, titleKey: "landing.showRow2Title", descKey: "landing.showRow2Desc", chipClass: "bg-primary/10 text-primary", status: "sandbox" },
  { icon: Braces, titleKey: "landing.capApi", descKey: "landing.showRow3Desc", chipClass: "bg-muted/60 text-foreground", status: "none" },
];

export function Showcase() {
  const { t } = useI18n();
  // Row→mock linkage (ISSUE-127 P9): `active` holds the hovered row's
  // index — 0 emphasizes the widget card, 2 the API fragment, 1 dims the
  // whole mock (WA has no live surface here). Mirrors the night-band's
  // row→dot hover linkage, but hover-only: these rows are informational
  // (nothing activates on click/Enter), so focusability would advertise a
  // false affordance; the linkage is decorative-instrumental.
  const [active, setActive] = React.useState<number | null>(null);
  return (
    <section
      id="showcase"
      tabIndex={-1}
      className="scroll-mt-24 bg-muted border-y border-border/60 py-20 md:py-28"
    >
      {/* ISSUE-108 band rhythm: muted here, paper testimonials next, muted
          comparison, paper pricing — the strict alternation holds page-wide
          (the old paper→paper→paper stretch was the longest flat run). */}
      <div className={SECTION_WRAP}>
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
          {/* Copy column — editorial head reads from the inline-start edge. */}
          <div>
            <SectionHead
              align="start"
              eyebrow={t("landing.showEyebrow")}
              title={t("landing.showTitle")}
            />
            {/* Channel rows — the Item kit (ISSUE-101 B1 grammar): compact
                outline rows with a tinted icon chip and a one-line subtitle
                (NOT prose paragraphs); the tints map to the mock's layers,
                and each row carries its honest status at the inline end.
                Hovering a row steers the mock on the right (P9 linkage,
                below). */}
            <Reveal delay={0.06} className="mt-8">
              <ItemGroup className="gap-3">
                {CHANNEL_ROWS.map((row, i) => (
                  <Item
                    key={row.titleKey}
                    variant="outline"
                    onMouseEnter={() => setActive(i)}
                    onMouseLeave={() => setActive(null)}
                  >
                    <ItemMedia className={cn("size-9 rounded-lg", row.chipClass)}>
                      <row.icon className="size-4" aria-hidden />
                    </ItemMedia>
                    <ItemContent>
                      <ItemTitle>{t(row.titleKey)}</ItemTitle>
                      {/* The kit's subtitle slot; no line clamp so the WA
                          sandbox wording can never truncate (honesty law). */}
                      <ItemDescription>{t(row.descKey)}</ItemDescription>
                    </ItemContent>
                    {row.status === "live" ? (
                      /* Success LED — the widget channel ships live (the
                         demo widget on this very page). */
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span className="size-2 rounded-full bg-success ring-4 ring-success/10" aria-hidden />
                        <span className="sr-only">{t("landing.chatAgentStatus")}</span>
                      </span>
                    ) : row.status === "sandbox" ? (
                      /* Muted LED — NEVER success green: WhatsApp is sandbox
                         until Meta approval; the subtitle says it verbatim. */
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span className="size-2 rounded-full bg-muted-foreground/60 ring-4 ring-muted-foreground/10" aria-hidden />
                        <span className="sr-only">{t("landing.floatWhatsapp")}</span>
                      </span>
                    ) : null}
                  </Item>
                ))}
              </ItemGroup>
            </Reveal>
          </div>

          {/* Product mock — MINIMAL (user mandate: less detail, clean):
              ONE flat widget card + one flat API fragment. The old 3-layer
              rotated stack (WA back card, skeleton bars, footer chips) read
              busy; the channel rows on the left already carry WA + status,
              so the mock shows only the flagship surface. P9 linkage: the
              hovered row on the left steers a ~200ms ease-out emphasis
              (widget/API rows) or the WA dim — the section's only motion,
              hover-driven; no focusable elements (nothing is operable). */}
          <Reveal delay={0.07} className="relative mx-auto mt-2 w-full max-w-md lg:mt-0 lg:max-w-none">
            <div
              aria-hidden
              className={cn(
                "absolute -inset-x-2 top-6 bottom-4 rounded-[2rem] bg-primary/10 blur-2xl transition-opacity duration-200 ease-out",
                active === 1 && "opacity-60",
              )}
            />

            {/* The widget card — feature-ring (hero-adjacent showcase
                surface), flat. The demo exchange is the section's OWN pair
                (showWidgetQ/A — a payment-methods question, globally legible
                per ISSUE-117), keeping the citation chip grammar from
                hero-console. */}
            <div
              className={cn(
                "feature-ring relative z-10 rounded-2xl transition-[box-shadow,opacity] duration-200 ease-out",
                // Widget row hovered → brief ring + one shadow step up
                // (no glow, no scale jump).
                active === 0 ? "shadow-2xl ring-1 ring-primary/40" : "shadow-xl",
                // WhatsApp row hovered → the whole mock dims (honest:
                // WA has no live surface in this mock).
                active === 1 && "opacity-60",
              )}
            >
              <div className="flex items-center gap-2 border-b border-border/70 px-4 py-3">
                {/* Solid dot — no pulse; the page's ambient budget is spent
                    on the hero demo (ISSUE-082/§1.2). */}
                <span className="size-2 rounded-full bg-success" aria-hidden />
                <p className="text-sm font-bold">{t("landing.capWidget")}</p>
              </div>
              <div className="flex flex-col gap-2.5 p-4 pb-5">
                <p className="w-fit max-w-[85%] rounded-2xl rounded-es-md border bg-card px-3.5 py-2 text-sm leading-relaxed shadow-sm">
                  {t("landing.showWidgetQ")}
                </p>
                <div className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-ee-md bg-primary px-3.5 py-2 text-sm leading-relaxed text-primary-foreground shadow-sm">
                  {t("landing.showWidgetA")}
                  <span className="mt-2 flex w-fit items-center gap-1 rounded-md bg-accent px-2 py-1 text-2xs font-semibold text-accent-foreground">
                    <BookOpen className="size-3" aria-hidden />
                    {t("landing.chatCite")}
                  </span>
                </div>
              </div>
              {/* Mock composer — decorative (aria-hidden, spans only). */}
              <div aria-hidden className="border-t border-border/70 p-3">
                <div className="flex items-center gap-2 rounded-full border bg-muted/40 ps-4 pe-1.5 py-1.5">
                  <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                    {t("landing.chatInputPh")}
                  </span>
                  <span className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <SendHorizontal className="size-3.5 flip-rtl" aria-hidden />
                  </span>
                </div>
              </div>
            </div>

            {/* Flat API fragment — REAL shipped shapes only (the public
                endpoint src/app/api/v1/messages, the documented key prefix,
                a real webhook event — lead.created), dir="ltr" (code is
                direction-neutral inside RTL copy). No secrets/values. */}
            <div
              dir="ltr"
              className={cn(
                "relative z-20 mt-4 w-[80%] rounded-xl border bg-muted/60 p-3 font-mono text-xs leading-relaxed transition-[box-shadow,opacity] duration-200 ease-out",
                // API row hovered → the same brief ring + shadow step the
                // widget card gets.
                active === 2 ? "shadow-lg ring-1 ring-primary/40" : "shadow-md",
                active === 1 && "opacity-60",
              )}
            >
              <p className="font-semibold text-foreground">POST /api/v1/messages</p>
              <p className="text-muted-foreground">Authorization: Bearer wasil_…</p>
              <p className="text-muted-foreground">webhook: lead.created</p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
