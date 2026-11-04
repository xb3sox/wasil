import { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { runRetentionSweep } from "@/lib/server/retention";
import { CRON_SECRET, IS_PROD, DEMO_MODE } from "@/lib/server/config";

/**
 * POST /api/cron/retention — manual/external trigger for the data-retention
 * sweeper (the in-process scheduler in instrumentation.ts runs it every 6h;
 * this endpoint exists for platform cron systems and on-demand runs).
 *
 * Auth: `Authorization: Bearer <CRON_SECRET>`. In dev/sandbox (no secret set)
 * unauthenticated calls are allowed so the flow is testable end-to-end; in
 * production without CRON_SECRET the endpoint is disabled (404).
 */
export async function POST(req: NextRequest) {
  try {
    if (!CRON_SECRET) {
      if (IS_PROD && !DEMO_MODE) return new Response(null, { status: 404 });
    } else {
      const auth = req.headers.get("authorization") ?? "";
      const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
      if (token !== CRON_SECRET) return new Response(null, { status: 404 });
    }
    const result = await runRetentionSweep();
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
