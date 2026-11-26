import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/server/http";
import { rateLimit, clientIp } from "@/lib/server/ratelimit";
import { widgetCorsHeaders, withCors } from "@/lib/server/agent-utils";
import { findAgentForWidget } from "@/lib/server/demo";
import { API_ERROR_CODES } from "@/lib/types";

/**
 * ISSUE-107 P3-1 — widget embed-ping. The embedded widget script (public/
 * widget.js) fires one fire-and-forget POST on init; the first verified
 * EXTERNAL load stamps Agent.firstEmbeddedAt, which is the real data source
 * behind the onboarding `embedWidget` step (never a fabricated
 * "config exists" signal).
 *
 * Truth rules, enforced here:
 * - Same-origin pings (the app's own live preview in Channels, our hosted
 *   /chat pages) do NOT count — the Origin/Referer host equals our own host.
 * - No Origin AND no Referer (curl, file://) does NOT count — an unguessable
 *   embed signal must come from a real browser context.
 * - Origin not in the agent's allowlist (when configured) does NOT count —
 *   that embed is broken by policy; recording it would lie to the operator.
 * - Idempotent: once firstEmbeddedAt is set, no further writes.
 *
 * Always answers 204 (empty) so the widget can fire-and-forget; errors on
 * this path must never surface in a customer's page console.
 */
export async function OPTIONS(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  try {
    const { publicId } = await params;
    const agent = await db.agent.findUnique({ where: { publicId }, select: { allowedOrigins: true } });
    return withCors(new Response(null, { status: 204 }), widgetCorsHeaders(agent?.allowedOrigins ?? "[]", req));
  } catch {
    return withCors(new Response(null, { status: 204 }), widgetCorsHeaders("[]", req));
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  try {
    const { publicId } = await params;
    // Public + unauthenticated DB writes on every page load of a customer
    // site must stay bounded per IP (same budget family as the config GET).
    const rl = rateLimit(`wembed:${clientIp(req)}`, 30, 60_000);
    if (!rl.ok) {
      // Rate limited = this page already pinged successfully this visit; a
      // 429 here is noise, not signal — answer 204 like every other path.
      return withCors(new Response(null, { status: 204 }), widgetCorsHeaders("[]", req));
    }

    // ── embed-truth gates ────────────────────────────────────────────────
    const originHeader = req.headers.get("origin") ?? req.headers.get("referer") ?? "";
    let originHost = "";
    try {
      originHost = originHeader ? new URL(originHeader).host : "";
    } catch {
      originHost = ""; // malformed header — treat as unverifiable
    }
    // Unverifiable (no/malformed Origin+Referer) or our own origin (the
    // Channels live preview / hosted /chat page): not an external embed.
    if (!originHost || originHost === req.headers.get("host")) {
      return withCors(new Response(null, { status: 204 }), widgetCorsHeaders("[]", req));
    }

    const agent = await findAgentForWidget(publicId);
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "embed_invalid", 404);

    // Allowlist policy (mirror of the config route): a configured allowlist
    // that excludes this origin means the embed is non-functional there —
    // silently skip recording (a 403 would just spam the customer console).
    const allowed = (() => {
      try {
        const list: unknown = JSON.parse(agent.allowedOrigins || "[]");
        return Array.isArray(list) && list.length > 0 ? list.map(String) : [];
      } catch {
        return [];
      }
    })();
    if (allowed.length > 0 && !allowed.includes(originHeader)) {
      return withCors(new Response(null, { status: 204 }), widgetCorsHeaders(agent.allowedOrigins, req));
    }

    // Idempotent first-embed stamp — only the null → now transition writes.
    if (agent.firstEmbeddedAt == null) {
      await db.agent.update({
        where: { id: agent.id },
        data: { firstEmbeddedAt: new Date() },
      });
    }

    return withCors(new Response(null, { status: 204 }), widgetCorsHeaders(agent.allowedOrigins, req));
  } catch {
    // Fire-and-forget contract: never leak an error body to the host page.
    return withCors(new Response(null, { status: 204 }), widgetCorsHeaders("[]", req));
  }
}
