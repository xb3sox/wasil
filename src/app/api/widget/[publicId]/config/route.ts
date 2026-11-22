import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { publicAgentData, assertAllowedOrigin, widgetCorsHeaders, withCors } from "@/lib/server/agent-utils";
import { findAgentForWidget } from "@/lib/server/demo";
import { parseJson } from "@/lib/server/json";
import { WIDGET_DEFAULT_COLOR } from "@/lib/widget-brand";
import { API_ERROR_CODES } from "@/lib/types";
import type { WidgetConfig } from "@/lib/types";

/** Widget-facing config blob — includes the Task 4-b behaviour fields. */
type PublicWidgetConfig = WidgetConfig & {
  /** Auto-open delay in seconds (0-60; 0/absent = off). */
  delay?: number;
  /** White-label v2 flag — hides the attribution badge (default false). */
  hideBranding?: boolean;
  /** 1-2 letter bubble head; empty/absent = derived from displayName. */
  avatarInitial?: string;
};

/** CORS preflight for cross-site widget embedding. */
export async function OPTIONS(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  // Contract consistency: a DB hiccup must not turn the preflight into an
  // opaque 500 — degrade to a bodyless 204 (browsers only need the headers).
  try {
    const { publicId } = await params;
    const agent = await db.agent.findUnique({ where: { publicId }, select: { allowedOrigins: true } });
    return new Response(null, {
      status: 204,
      headers: widgetCorsHeaders(agent?.allowedOrigins ?? "[]", req),
    });
  } catch {
    return new Response(null, { status: 204, headers: widgetCorsHeaders("[]", req) });
  }
}

/** Public widget config — only non-sensitive fields, origin-checked. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  try {
    const { publicId } = await params;
    // Last public widget route without a limit — unauthenticated DB lookups on
    // every page load of a customer site must still be bounded per IP.
    const rl = rateLimit(`wcfg:${clientIp(req)}`, 30, 60_000);
    if (!rl.ok) {
      return withCors(await jsonOk({ code: API_ERROR_CODES.RATE_LIMIT, message: "عدد كبير من الطلبات" }, { status: 429 }), widgetCorsHeaders("[]", req));
    }
    // Demo self-heal: heals ONLY a missing public-demo row on an unseeded DB
    // (ISSUE-086) — see findAgentForWidget in lib/server/demo.ts.
    const agent = await findAgentForWidget(publicId);
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "embed_invalid", 404);

    // Origin allowlist enforcement when configured
    assertAllowedOrigin(agent.allowedOrigins, req);
    const cors = widgetCorsHeaders(agent.allowedOrigins, req);

    if (agent.status !== "ACTIVE") {
      return withCors(await jsonOk({ active: false, reason: agent.status }), cors);
    }
    const pub = publicAgentData(agent);
    const cfg = parseJson<PublicWidgetConfig>(agent.widgetConfig, {});
    // Auto-open delay — the blob is parsed untyped from JSON, so clamp
    // defensively: NaN/negatives/huge values all degrade to sane bounds.
    const rawDelay = typeof cfg.delay === "number" && Number.isFinite(cfg.delay) ? Math.floor(cfg.delay) : 0;
    return withCors(
      await jsonOk({
        active: true,
        publicId,
        displayName: pub.displayName,
        greeting: pub.welcomeMessage,
        color: cfg.color || WIDGET_DEFAULT_COLOR,
        position: cfg.position || "end",
        defaultLanguage: agent.defaultLanguage,
        // Widget chrome language (S1): the conversation language is the
        // AGENT's, so the widget must localize its chrome from this field
        // instead of host-page heuristics (navigator.language / dir sniffing).
        // defaultLanguage is validated to "ar"|"en" at write time; the ternary
        // keeps the public contract closed even if a legacy row leaks a value.
        lang: agent.defaultLanguage === "en" ? "en" : "ar",
        // Prompt starters: up to 4 non-empty strings — the widgetConfig blob is
        // parsed untyped from JSON, so the runtime shape check stays defensive.
        suggestedPrompts: (cfg.suggestedPrompts ?? [])
          .filter((s) => typeof s === "string" && s.trim())
          .slice(0, 4),
        // White-label flag — the "Powered by واصل" badge shows unless explicitly off.
        showBranding: cfg.showBranding !== false,
        // Auto-open (seconds) — 0 keeps the panel closed until the visitor taps.
        delay: Math.max(0, Math.min(60, rawDelay)),
        // White-label v2 — widget hides the badge when showBranding is false OR this is true.
        hideBranding: cfg.hideBranding === true,
        // Bubble letter (≤2 graphemes); empty string = widget derives it from displayName.
        avatarInitial: typeof cfg.avatarInitial === "string" ? Array.from(cfg.avatarInitial.trim()).slice(0, 2).join("") : "",
        // ISSUE-127 C3 — pre-chat form flags. The blob is parsed untyped from
        // JSON, so the read degrades defensively: only a strictly-boolean
        // enabled AND at least one asked field arms the form (a legacy row
        // that smuggled enabled-with-no-fields falls back to the PII-free
        // default instead of rendering a dead screen).
        preChat: {
          enabled: cfg.preChat?.enabled === true && (cfg.preChat.askName === true || cfg.preChat.askPhone === true),
          askName: cfg.preChat?.askName === true,
          askPhone: cfg.preChat?.askPhone === true,
        },
      }),
      cors,
    );
  } catch (e) {
    const { publicId } = await params;
    const agent = await db.agent.findUnique({ where: { publicId }, select: { allowedOrigins: true } }).catch(() => null);
    return withCors(await handleApiError(e), widgetCorsHeaders(agent?.allowedOrigins ?? "[]", req));
  }
}
