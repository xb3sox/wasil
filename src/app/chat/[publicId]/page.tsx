import { cookies } from "next/headers";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { parseJson } from "@/lib/server/json";
import { WIDGET_DEFAULT_COLOR } from "@/lib/widget-brand";
import { sharepage } from "@/lib/i18n/dicts/sharepage";
import { BrandMark } from "@/components/shared/brand-mark";
import ChatClient, { type SharePageConfig } from "./chat-client";
import type { WidgetConfig } from "@/lib/types";

// ─────────────────────────────────────────────────────────────────────────────
// Public agent share page ("Agent Page", Chatbase parity) — /chat/<publicId>.
// Standalone by design: no dashboard shell, no I18nProvider, no auth. The root
// layout already resolves <html lang/dir> from the wasil_lang cookie; this
// page only reads the same cookie to pick the matching strings and passes the
// initial language down — the client component pulls the full bilingual dict
// itself (client-side toggle) and NEVER leaks org/user data — only the same
// public fields the widget config endpoint exposes.
// ─────────────────────────────────────────────────────────────────────────────

type PageParams = { params: Promise<{ publicId: string }> };

function readLang(saved: string | undefined): "ar" | "en" {
  return saved === "en" ? "en" : "ar";
}

/** Title follows the agent's public identity; inactive/missing → localized fallback. */
export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { publicId } = await params;
  const lang = readLang((await cookies()).get("wasil_lang")?.value);
  let title: string = sharepage[lang].sharepage.notAvailable;
  try {
    const agent = await db.agent.findUnique({
      where: { publicId },
      select: { name: true, status: true, widgetConfig: true },
    });
    if (agent && agent.status === "ACTIVE") {
      const cfg = parseJson<WidgetConfig>(agent.widgetConfig, {});
      title = cfg.displayName || agent.name;
    }
  } catch {
    /* metadata is best-effort — never block rendering on it */
  }
  return { title };
}

export default async function AgentSharePage({ params }: PageParams) {
  const { publicId } = await params;
  const lang = readLang((await cookies()).get("wasil_lang")?.value);
  const dict = sharepage[lang].sharepage;

  const agent = await db.agent.findUnique({ where: { publicId } }).catch(() => null);
  if (!agent || agent.status !== "ACTIVE") {
    // Friendly branded screen instead of the default 404 — no existence
    // details, no org data, just the teal brand and a localized explanation.
    return (
      <main
        dir={lang === "ar" ? "rtl" : "ltr"}
        className="flex min-h-dvh items-center justify-center bg-background p-6"
      >
        {/* R3 (FE-4): D20 grants the share page rounded-2xl p-6 (rounded-3xl
            p-8 is reserved for the marketing CTA band). Flat by law — the
            border carries the card. */}
        <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center">
          {/* Real platform mark — was an inline-hex "و" glyph chip (brand drift). */}
          <div className="mx-auto mb-4 flex justify-center">
            <BrandMark size={56} rounded="rounded-2xl" />
          </div>
          <h1 className="text-lg font-semibold text-foreground">{dict.notAvailable}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{dict.notAvailableDesc}</p>
          {/* dir="auto": poweredBy is a localized mixed AR/Latin string — a
              forced LTR base direction scrambled the Arabic run order. */}
          <p className="mt-6 text-xs text-muted-foreground/70" dir="auto">
            {dict.poweredBy}
          </p>
        </div>
      </main>
    );
  }

  const cfg = parseJson<WidgetConfig>(agent.widgetConfig, {});
  const displayName = (cfg.displayName || agent.name || "Wasil AI").trim();
  // First letter/digit of the display name — works for Arabic and Latin alike.
  const avatarInitial = (displayName.match(/[\p{L}\p{N}]/u)?.[0] ?? "و").toUpperCase();
  // Inline-style color hardening: the widgetConfig blob is org-authored JSON,
  // so only an explicit hex reaches CSS — anything else falls back to brand.
  const color = /^#[0-9a-fA-F]{3,8}$/.test(cfg.color ?? "") ? (cfg.color as string) : WIDGET_DEFAULT_COLOR;

  const config: SharePageConfig = {
    displayName,
    avatarInitial,
    welcomeMessage: cfg.welcomeMessage || agent.greeting || dict.welcomeFallback,
    color,
    suggestedPrompts: (cfg.suggestedPrompts ?? [])
      .filter((s): s is string => typeof s === "string" && !!s.trim())
      .slice(0, 4),
    showBranding: cfg.showBranding !== false,
  };

  // The client owns post-mount language switching (wasil_share_lang); the
  // cookie only decides the server-painted first render.
  return <ChatClient publicId={publicId} lang={lang} config={config} />;
}
