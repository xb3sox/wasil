import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk, HttpError } from "@/lib/server/http";
import { publicAgentData } from "@/lib/server/agent-utils";
import { parseJson } from "@/lib/server/json";
import { API_ERROR_CODES } from "@/lib/types";
import type { WidgetConfig } from "@/lib/types";

/** Public widget config — only non-sensitive fields, origin-checked. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ publicId: string }> }) {
  try {
    const { publicId } = await params;
    const agent = await db.agent.findUnique({ where: { publicId } });
    if (!agent) throw new HttpError(API_ERROR_CODES.NOT_FOUND, "embed_invalid", 404);

    // Origin allowlist enforcement when configured
    const allowed = parseJson<string[]>(agent.allowedOrigins, []);
    if (allowed.length > 0) {
      const origin = req.headers.get("origin") ?? req.headers.get("referer") ?? "";
      const host = (() => {
        try {
          return new URL(origin).host;
        } catch {
          return "";
        }
      })();
      const ok = allowed.some((a) => host === a.replace(/^https?:\/\//, ""));
      if (!ok) throw new HttpError(API_ERROR_CODES.FORBIDDEN, "origin_not_allowed", 403);
    }

    if (agent.status !== "ACTIVE") {
      return jsonOk({ active: false, reason: agent.status });
    }
    const pub = publicAgentData(agent);
    const cfg = parseJson<WidgetConfig>(agent.widgetConfig, {});
    return jsonOk({
      active: true,
      publicId,
      displayName: pub.displayName,
      greeting: pub.welcomeMessage,
      color: cfg.color || "#0f766e",
      position: cfg.position || "end",
      defaultLanguage: agent.defaultLanguage,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
