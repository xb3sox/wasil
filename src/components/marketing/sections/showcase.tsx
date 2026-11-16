"use client";

/* ── Showcase / integrations (editorial break; absorbs capabilities) ─

   Design: DESIGN-DECISIONS §2 row 6 — left column = copy + channel rows +
   security chips + one soft CTA; right column = layered STATIC product mock
   (WhatsApp thread back layer → website widget front layer → API fragment).
   Honesty law (UX-RESEARCH §2): showRow2Desc keeps the WhatsApp sandbox
   disclosure verbatim, the WhatsApp sample thread carries a sampleCaption
   chip, the API fragment shows only real endpoint/event shapes (no secrets),
   and no metrics/uptime/traction numbers appear anywhere. */

import {
  BookOpen,
  Braces,
  CreditCard,
  Globe,
  MessageCircle,
  SendHorizontal,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { IconTile, Reveal, SectionHead, TILE_SURFACE } from "./shared";

// Channel rows — row titles reuse the capability dict keys (capWidget/capApi)
// absorbed from the capabilities band; row 2's description is the pinned
// sandbox disclosure and must render verbatim.
const CHANNEL_ROWS: { icon: LucideIcon; titleKey: string; descKey: string }[] = [
  { icon: Globe, titleKey: "landing.capWidget", descKey: "landing.showRow1Desc" },
  { icon: MessageCircle, titleKey: "landing.showRow2Title", descKey: "landing.showRow2Desc" },
  { icon: Braces, titleKey: "landing.capApi", descKey: "landing.showRow3Desc" },
];

// Verified security facts carried over from the capabilities band (dict keys
// stay test-pinned). capSecuritySub is deliberately omitted here — the chips
// plus the comparison table carry the detail.
const SECURITY_CHIPS = [
  "landing.capIsolation",
  "landing.capRoles",
  "landing.capAudit",
  "landing.cap2fa",
] as const;

export function Showcase({ onAuth }: { onAuth?: (intent?: "signup") => void }) {
  const { t } = useI18n();
  return (
    <section
      id="showcase"
      tabIndex={-1}
      className="scroll-mt-24 border-t border-border/60 py-20 focus-visible:outline-none md:py-28"
    >
      {/* Paper zone — no band bg here; the proof band owns the contrast
          rhythm (DESIGN-DECISIONS §1.1). */}
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
          {/* Copy column — editorial head reads from the inline-start edge. */}
          <div>
            <SectionHead
              align="start"
              eyebrow={t("landing.showEyebrow")}
              title={t("landing.showTitle")}
              sub={t("landing.showSub")}
            />
            {/* Channel rows — one consistent accent treatment: an
                inline-start brand bar per row (logical border-s, RTL-safe). */}
            <Reveal delay={0.06} className="mt-8 flex flex-col gap-5">
              {CHANNEL_ROWS.map((row) => (
                <div key={row.titleKey} className="border-s-2 border-primary/20 ps-4">
                  <div className="flex items-start gap-3.5">
                    <IconTile icon={row.icon} />
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold md:text-base">{t(row.titleKey)}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t(row.descKey)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </Reveal>
            <Reveal delay={0.09}>
              {/* Trust chips — the capabilities band's security facts,
                  condensed. */}
              <div className="mt-8">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground rtl:tracking-normal">
                  {t("landing.capSecurityTitle")}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {SECURITY_CHIPS.map((key) => (
                    <Badge key={key} variant="outline" className="h-7 rounded-full px-3">
                      {t(key)}
                    </Badge>
                  ))}
                  {/* Stripe-ready billing — the honest payments claim
                      (sandbox checkout; no Mada/Apple Pay wording). */}
                  <Badge variant="outline" className="h-7 gap-1.5 rounded-full px-3">
                    <CreditCard aria-hidden />
                    {t("landing.showBilling")}
                  </Badge>
                </div>
              </div>
              {/* Soft CTA — mid-page conversion access; the onAuth handler is
                  the landing's single router-based auth entry (same spine as
                  comparison/pricing). Visible on every breakpoint. */}
              <div className="mt-8">
                <Button
                  className="h-11 rounded-full px-7 text-sm font-semibold shadow-lg shadow-primary/25 hover:-translate-y-px hover:shadow-xl hover:shadow-primary/30"
                  onClick={() => onAuth?.("signup")}
                >
                  {t("landing.ctaStart")}
                </Button>
              </div>
            </Reveal>
          </div>

          {/* Product mock — layered stack, STATIC (motion law: Reveal
              entrances only; no loops/shimmer/ping). The fragments are real
              text doubling as illustration + spec; only the glow and the
              status dot are aria-hidden decoration, and the mock holds no
              focusable elements. Stagger geometry is mirror-safe: overlap is
              vertical (-mt) plus logical ms-auto, rotations pair with rtl
              mirrors like hero-chat does. */}
          <Reveal delay={0.07} className="relative mx-auto mt-2 w-full max-w-md lg:mt-0 lg:max-w-none">
            <div
              aria-hidden
              className="absolute -inset-x-2 top-8 bottom-6 rounded-[2.5rem] bg-primary/10 blur-2xl"
            />

            {/* Back layer — WhatsApp thread card. Bubbles are sample lines
                (solEcomQ/solEcomA); the sampleCaption chip keeps the
                illustrative-data disclosure visible (text-xs, honesty law). */}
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
                <p className="w-fit max-w-[85%] rounded-2xl rounded-es-md bg-muted px-3.5 py-2 text-sm leading-relaxed">
                  {t("landing.solEcomQ")}
                </p>
                <p className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-ee-md bg-primary/10 px-3.5 py-2 text-sm leading-relaxed">
                  {t("landing.solEcomA")}
                </p>
              </div>
            </div>

            {/* Front layer — website widget card. feature-ring is the one
                rare decoration (hero-adjacent showcase tiles only); it
                paints its own card surface, so no bg-card here. The demo
                exchange is the Arabic product sample (bentoArQ/bentoArReply)
                with the citation chip grammar from hero-chat. */}
            <div className="feature-ring relative z-10 -mt-8 ms-auto w-[88%] rotate-1 rounded-2xl shadow-xl rtl:-rotate-1">
              <div className="flex items-center gap-2 border-b border-border/70 px-4 py-3">
                {/* Solid dot — no pulse; the page's ambient budget is spent
                    on the hero demo (ISSUE-082/§1.2). */}
                <span className="size-2 rounded-full bg-success" aria-hidden />
                <p className="text-sm font-bold">{t("landing.capWidget")}</p>
              </div>
              <div className="flex flex-col gap-2.5 p-4">
                <p className="w-fit max-w-[85%] rounded-2xl rounded-es-md border bg-card px-3.5 py-2 text-sm leading-relaxed shadow-sm">
                  {t("landing.bentoArQ")}
                </p>
                <div className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-ee-md bg-primary px-3.5 py-2 text-sm leading-relaxed text-primary-foreground shadow-sm">
                  {t("landing.bentoArReply")}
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

            {/* Floating API fragment — REAL shipped shapes only: the public
                endpoint (src/app/api/v1/messages), the documented key prefix,
                and a real webhook event (lead.created). dir="ltr" explicitly:
                code is direction-neutral inside RTL copy. No secrets/values. */}
            <div
              dir="ltr"
              className="relative z-20 mt-4 w-[76%] rounded-xl border bg-muted/60 p-3 font-mono text-2xs leading-relaxed shadow-md"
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
