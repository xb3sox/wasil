import { describe, expect, it } from "vitest";
import { GET as healthGET } from "@/app/api/health/route";
import { withRequestScope } from "../setup/next-context";

/**
 * ISSUE-031 integration suite — the load-balancer health probe (QA-4).
 * Pins src/app/api/health/route.ts GET: 200 + the FROZEN body shape
 * { ok, service, checks.db, latencyMs }. Extra keys are a contract change
 * (F-20: version/uptimeSec were deliberately removed because they fingerprint
 * the build/runtime for attackers — a regression must fail loudly here).
 * The DB is the real throwaway SQLite, so checks.db reports "up".
 */

const FROZEN_KEYS = ["ok", "service", "checks", "latencyMs"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface HealthBody {
  ok: boolean;
  service: string;
  checks: { db: string };
  latencyMs: number;
}

describe("GET /api/health (route.ts:10-31) — probe contract", () => {
  it("returns 200 with EXACTLY the frozen key set when the DB answers", async () => {
    const res = await healthGET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as HealthBody;

    // No extra keys, none missing — Object.keys equality (order-agnostic).
    expect(Object.keys(body).sort()).toEqual([...FROZEN_KEYS].sort());
    expect(body.ok).toBe(true);
    expect(body.service).toBe("wasil-ai");
    expect(body.checks).toEqual({ db: "up" });
    expect(typeof body.latencyMs).toBe("number");
    expect(body.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("echoes the request id via the jsonOk funnel (x-request-id)", async () => {
    // Inbound id present → echoed verbatim; absent → a fresh UUID is minted.
    const echoed = await withRequestScope({ "x-request-id": "lb-probe-1" }, () => healthGET());
    expect(echoed.headers.get("x-request-id")).toBe("lb-probe-1");

    const fresh = await healthGET();
    expect(fresh.headers.get("x-request-id")).toMatch(UUID_RE);
  });
});
