import { db } from "@/lib/db";
import { jsonOk } from "@/lib/server/http";

/**
 * Liveness + readiness probe for load balancers / uptime monitors.
 * GET /api/health → 200 {ok:true, ...} when the DB answers, 503 otherwise.
 * Intentionally dependency-light (no AI round-trip — that would make the
 * probe flap on provider hiccups; use /api for the trivial liveness ping).
 */
export async function GET() {
  const started = Date.now();
  let dbOk = false;
  try {
    await db.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }
  return jsonOk(
    {
      ok: dbOk,
      service: "wasil-ai",
      checks: { db: dbOk ? "up" : "down" },
      latencyMs: Date.now() - started,
      // F-20 (audit): version + uptimeSec removed from the public payload —
      // they fingerprint the build/runtime for attackers (uptime betrays
      // recent deploys/restarts; version maps to public CVE lists).
    },
    { status: dbOk ? 200 : 503 },
  );
}
