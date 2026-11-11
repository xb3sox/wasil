import { NextRequest } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { runRetentionSweep } from "@/lib/server/retention";
import { CRON_SECRET, IS_PROD } from "@/lib/server/config";

/**
 * POST /api/cron/retention — manual/external trigger for the data-retention
 * sweeper (the in-process scheduler in instrumentation.ts runs it every 6h;
 * this endpoint exists for platform cron systems and on-demand runs).
 *
 * Auth: `Authorization: Bearer <CRON_SECRET>`. In dev/sandbox (no secret set)
 * unauthenticated calls are allowed so the flow is testable end-to-end; in
 * production without CRON_SECRET the endpoint is disabled (404). R3 (SEC-2):
 * DEMO_MODE no longer exempts production — demo-login/seed hard-block on
 * IS_PROD, and this sweeper (bulk deletes) must never be reachable there.
 */
export async function POST(req: NextRequest) {
  try {
    if (!CRON_SECRET) {
      if (IS_PROD) return new Response(null, { status: 404 });
    } else {
      const auth = req.headers.get("authorization") ?? "";
      const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
      // F-20 (audit): `token !== CRON_SECRET` leaks match-prefix timing.
      // Compare SHA-256 digests via timingSafeEqual instead — hashing
      // normalizes both sides to a fixed 32-byte length (timingSafeEqual's
      // hard requirement) and erases any length difference between the
      // presented token and the configured secret.
      const given = createHash("sha256").update(token).digest();
      const expected = createHash("sha256").update(CRON_SECRET).digest();
      if (!timingSafeEqual(given, expected)) return new Response(null, { status: 404 });
    }
    const result = await runRetentionSweep();
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
