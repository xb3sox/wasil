"use client";

/* ── Capabilities band (verified platform facts, no future promises) ─ */

import { CalendarCheck, Globe, KeyRound, MessageCircle, ScrollText, ShieldCheck, UserCheck, Users, Wand2, Webhook, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { Reveal, SectionHead, TILE_SURFACE } from "./shared";

const CAP_CHANNELS: { icon: LucideIcon; labelKey: string }[] = [
  { icon: Globe, labelKey: "landing.capWidget" },
  { icon: MessageCircle, labelKey: "landing.capWhatsapp" },
  { icon: Webhook, labelKey: "landing.capApi" },
  { icon: CalendarCheck, labelKey: "landing.capAppts" },
  { icon: Wand2, labelKey: "landing.capActions" },
  { icon: UserCheck, labelKey: "landing.capHandoff" },
];

const CAP_SECURITY: { icon: LucideIcon; labelKey: string }[] = [
  { icon: ShieldCheck, labelKey: "landing.capIsolation" },
  { icon: Users, labelKey: "landing.capRoles" },
  { icon: ScrollText, labelKey: "landing.capAudit" },
  { icon: KeyRound, labelKey: "landing.cap2fa" },
];

export function Capabilities() {
  const { t } = useI18n();
  return (
    <section className="bg-muted/40 py-16 md:py-24">
      <div className="mx-auto max-w-7xl px-4">
        {/* Section heading — this was the only band on the page without an
            h2: the document outline dropped straight from Comparison's h2
            to the card-level h3s, breaking the eyebrow→title→sub rhythm
            (ISSUE-089 audit). */}
        <SectionHead
          eyebrow={t("landing.capsEyebrow")}
          title={t("landing.capsTitle")}
          sub={t("landing.capsSub")}
        />
        <div className="mt-12 grid gap-5 lg:grid-cols-2">
          <Reveal className="h-full">
            <div className={cn(TILE_SURFACE, "p-6")}>
              <h3 className="text-lg font-bold">{t("landing.capChannelsTitle")}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t("landing.capChannelsSub")}</p>
              <ul className="mt-5 flex flex-wrap gap-2.5">
                {CAP_CHANNELS.map((c) => (
                  <li
                    key={c.labelKey}
                    className="flex min-h-11 items-center gap-2 rounded-full border bg-background/60 px-3.5 py-2 text-sm font-medium sm:min-h-0"
                  >
                    <c.icon className="size-4 shrink-0 text-primary" aria-hidden />
                    {t(c.labelKey)}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
          <Reveal delay={0.07} className="h-full">
            <div className={cn(TILE_SURFACE, "p-6")}>
              <h3 className="text-lg font-bold">{t("landing.capSecurityTitle")}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t("landing.capSecuritySub")}</p>
              <ul className="mt-5 flex flex-wrap gap-2.5">
                {CAP_SECURITY.map((c) => (
                  <li
                    key={c.labelKey}
                    className="flex min-h-11 items-center gap-2 rounded-full border bg-background/60 px-3.5 py-2 text-sm font-medium sm:min-h-0"
                  >
                    <c.icon className="size-4 shrink-0 text-primary" aria-hidden />
                    {t(c.labelKey)}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
