"use client";

/* ── Showcase / integrations — the channels band (editorial break) ──

   Design: start column = editorial head + Item-kit channel rows (compact
   one-line rows, NOT prose paragraphs — REV-D); end column = layered
   STATIC product mock (WhatsApp channel card back layer → website widget
   front layer → flat API fragment bottom layer). The rows' icon-chip tints
   map 1:1 to the mock layers they feed (widget=primary, WA=primary/10,
   API=muted/60) so the two columns read as one system. REV-C R4: this
   section is now purely channels — the security chips moved down to the
   pricing flank, where they answer the price objection at its peak.
   Honesty law (docs/CONSTITUTION.md A11): showRow2Desc keeps the WhatsApp sandbox
   disclosure verbatim (and its LED stays muted, never green), the
   WhatsApp card carries a sampleCaption chip, the API fragment shows only
   real endpoint/event shapes (no secrets), and no metrics/uptime/traction
   numbers appear anywhere. */

import {
  BookOpen,
  Braces,
  Globe,
  MessageCircle,
  SendHorizontal,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
import { Reveal, SECTION_WRAP, SectionHead, TILE_SURFACE } from "./shared";

// Channel rows — titles reuse the capability dict keys (capWidget/capApi)
// absorbed from the capabilities band; row 2's description is the pinned
// sandbox disclosure and must render verbatim. chipClass tints each row's
// ItemMedia chip to match its layer on the right (widget=primary,
// WA=primary/10, API=muted/60); status picks the trailing LED: widget =
// live (success), WA = sandbox (muted), API = a small monochrome Braces
// chip — code is that channel's status surface.
const CHANNEL_ROWS: {
  icon: LucideIcon;
  titleKey: string;
  descKey: string;
  chipClass: string;
  status: "live" | "sandbox" | "api";
}[] = [
  { icon: Globe, titleKey: "landing.capWidget", descKey: "landing.showRow1Desc", chipClass: "bg-primary text-primary-foreground", status: "live" },
  { icon: MessageCircle, titleKey: "landing.showRow2Title", descKey: "landing.showRow2Desc", chipClass: "bg-primary/10 text-primary", status: "sandbox" },
  { icon: Braces, titleKey: "landing.capApi", descKey: "landing.showRow3Desc", chipClass: "bg-muted/60 text-foreground", status: "api" },
];

export function Showcase() {
  const { t } = useI18n();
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
                and each row carries its honest status at the inline end. */}
            <Reveal delay={0.06} className="mt-8">
              <ItemGroup className="gap-3">
                {CHANNEL_ROWS.map((row) => (
                  <Item key={row.titleKey} variant="outline">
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
                    ) : (
                      /* API row — a small monochrome Braces chip instead of
                         an LED. */
                      <span
                        aria-hidden
                        className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/60 text-muted-foreground"
                      >
                        <Braces className="size-3.5" />
                      </span>
                    )}
                  </Item>
                ))}
              </ItemGroup>
            </Reveal>
          </div>

          {/* Product mock — layered stack, STATIC (motion law: Reveal
              entrances only; no loops/shimmer/ping). The fragments are real
              text doubling as illustration + spec; only the glow and the
              status dot are aria-hidden decoration, and the mock holds no
              focusable elements. Stagger geometry is mirror-safe: overlap is
              vertical (-mt) plus logical ms-auto, rotations pair with rtl
              mirrors like hero-console does. */}
          <Reveal delay={0.07} className="relative mx-auto mt-2 w-full max-w-md lg:mt-0 lg:max-w-none">
            <div
              aria-hidden
              className="absolute -inset-x-2 top-8 bottom-6 rounded-[2.5rem] bg-primary/10 blur-2xl"
            />

            {/* Back layer — WhatsApp channel card. REV-C R4 bubble de-dup:
                the old sample thread (showWaQ/A) put a second bubble
                exchange on the page (the Solutions e-commerce tab owns the
                one on this stretch); the card body is now CHANNEL STATUS —
                a sandbox status dot and skeleton preview bars that suggest
                a conversation without text. The header keeps the
                sampleCaption chip, so the illustrative-data disclosure
                stays visible (honesty law). */}
            <div className={cn(TILE_SURFACE, "relative z-0 w-[92%] -rotate-1 shadow-sm rtl:rotate-1")}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-border/70 px-4 py-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <MessageCircle className="size-4" aria-hidden />
                </span>
                <p className="min-w-0 flex-1 truncate text-sm font-bold">{t("landing.showRow2Title")}</p>
                <span className="shrink-0 rounded-full border bg-background/60 px-2.5 py-1 text-xs text-muted-foreground">
                  {t("landing.sampleCaption")}
                </span>
              </div>
              {/* pb-10 reserves the overlap band (front card rises -mt-8) so
                  the widget card only ever covers card padding, never text. */}
              <div className="flex flex-col gap-2 p-4 pb-10">
                {/* Status row — muted dot, NEVER success green: WhatsApp is
                    sandbox (a green dot would claim a live integration the
                    product does not have yet — honesty law). */}
                <p className="flex items-center gap-2 text-xs font-semibold">
                  <span className="size-2 shrink-0 rounded-full bg-muted-foreground/60" aria-hidden />
                  {t("landing.floatWhatsapp")}
                </p>
                {/* Skeleton preview bars — decorative (aria-hidden): a
                    conversation preview without bubble text. */}
                <div aria-hidden className="mt-1 flex flex-col gap-2">
                  <span className="h-2 w-2/3 rounded bg-muted" />
                  <span className="h-2 w-1/2 rounded bg-muted" />
                </div>
              </div>
            </div>

            {/* Front layer — website widget card. feature-ring is the one
                rare decoration (hero-adjacent showcase tiles only); it
                paints its own card surface, so no bg-card here. The demo
                exchange is the section's OWN pair (showWidgetQ/A — a
                payment-methods question, globally legible per ISSUE-117),
                NOT the features bento's Dammam sample (ISSUE-108 dedupe),
                keeping the citation chip grammar from hero-console. */}
            <div className="feature-ring relative z-10 -mt-8 ms-auto w-[88%] rotate-1 rounded-2xl shadow-xl rtl:-rotate-1">
              <div className="flex items-center gap-2 border-b border-border/70 px-4 py-3">
                {/* Solid dot — no pulse; the page's ambient budget is spent
                    on the hero demo (ISSUE-082/§1.2). */}
                <span className="size-2 rounded-full bg-success" aria-hidden />
                <p className="text-sm font-bold">{t("landing.capWidget")}</p>
              </div>
              <div className="flex flex-col gap-2.5 p-4">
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
              {/* Mock composer — decorative (aria-hidden, spans only: nothing
                  in the mock joins the Tab order). */}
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
              {/* Footer mini-chips — real product capabilities (dict keys). */}
              <div className="flex flex-wrap gap-2 border-t border-border/70 px-4 py-2.5">
                <Badge variant="soft" className="h-6 rounded-full px-2.5 text-2xs">
                  {t("landing.capAppts")}
                </Badge>
                <Badge variant="soft" className="h-6 rounded-full px-2.5 text-2xs">
                  {t("landing.capHandoff")}
                </Badge>
              </div>
            </div>

            {/* Flat bottom layer — the API fragment, pulled INTO the stack:
                REAL shipped shapes only (the public endpoint
                src/app/api/v1/messages, the documented key prefix, a real
                webhook event — lead.created), inline-start aligned, w-[76%],
                NO rotation, dir="ltr" (code is direction-neutral inside RTL
                copy). No secrets/values. The three layers stagger
                deliberately: WA back (rotated, start), widget front (rotated,
                end), API fragment flat (start). */}
            <div
              dir="ltr"
              className="relative z-20 mt-4 w-[76%] rounded-xl border bg-muted/60 p-3 font-mono text-xs leading-relaxed shadow-md"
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
