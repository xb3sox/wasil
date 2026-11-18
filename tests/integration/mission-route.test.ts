import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { GET, isBookkeepingOnly } from "@/app/api/mission/route";
import { buildRequest, callRoute, jsonOf, seedSessionFor, seedUser } from "./helpers";

/**
 * ISSUE-102 — GET /api/mission ROUTE contract (the pure compute math is
 * pinned in tests/unit/mission-compute.test.ts; this file pins the layer
 * around it):
 *  - access matrix (ISSUE-110 phase 2, D27 amendment): 401 when
 *    unauthenticated, 403 for a logged-in WORKSPACE user, 200 for platform
 *    staff only — requirePlatformAdmin, not requireUser.
 *  - 200 happy path: full computed snapshot shape + Cache-Control: no-store.
 *  - 15s in-memory TTL: an immediate second read serves the same snapshot
 *    (identical computedAt — computed once per TTL window).
 *  - Missing state file with NO cached snapshot ⇒ honest 500 (never fake
 *    truth; requestId injected by the error funnel).
 *  - Missing state file WITH a cached snapshot ⇒ stale-cache fallback 200
 *    (deploy swaps must not blank the panel).
 *  - Bookkeeping-only exemption (D28) as a pure, deterministic predicate —
 *    ISSUE-102 fix: audit/ QA evidence screenshots no longer trigger a false
 *    verification-stamp drift banner, while any code change still does.
 *
 * Route cache is MODULE state: test order is deliberate —
 * 401 (no cache touch) → 403 workspace (no cache touch) → 500-fresh (no
 * cache) → 200-prime → TTL → fallback.
 */

const userHeaders = (token: string) => ({
  cookie: `wasil_session=${token}`,
  "sec-fetch-site": "same-origin",
});

const PROJECT_ROOT = process.cwd();
let scratch: string | undefined;
function enterScratch() {
  scratch ??= mkdtempSync(path.join(tmpdir(), "mission-route-"));
  process.chdir(scratch);
}
function leaveScratch() {
  process.chdir(PROJECT_ROOT);
}
afterAll(() => {
  leaveScratch();
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

interface Snapshot {
  product: { name: string };
  computedAt: string;
  statusLineKey: string;
  readyForRelease: boolean;
  releaseChecks: { allGatesPass: boolean; noOpenProductionBlockers: boolean; releaseApproved: boolean };
  drift: { behind: boolean };
  summary: {
    delivery: { percent: number; labelKey: string };
    verification: { percent: number; labelKey: string };
    readiness: { percent: number; labelKey: string };
    evidenceConfidence: { percent: number; labelKey: string };
    counts: Record<string, number>;
  };
  blockers: Array<{ id: string; score: number; blocksProduction: boolean }>;
  areas: Array<{ id: string; title: string; applies: boolean; milestones: unknown[] }>;
  gates: Array<{ id: string; status: string }>;
  nextAction: { title: string; why: string; severity: string } | null;
  history: unknown[];
}

describe("GET /api/mission — route contract (ISSUE-102)", () => {
  it("401 when unauthenticated (auth gate isolated from CSRF gate)", async () => {
    const res = await callRoute(GET, buildRequest("/api/mission"), {
      scopeHeaders: { "sec-fetch-site": "same-origin" },
    });
    expect(res.status).toBe(401);
    const body = await jsonOf<{ code?: string }>(res);
    expect(body.code).toBe("UNAUTHORIZED");
  });

  it("403 for a logged-in WORKSPACE user — platform staff only (ISSUE-110 phase 2)", async () => {
    const user = await seedUser(); // isPlatformAdmin defaults to false
    const token = await seedSessionFor(user.id);
    const res = await callRoute(GET, buildRequest("/api/mission"), {
      scopeHeaders: userHeaders(token),
    });
    expect(res.status).toBe(403);
    const body = await jsonOf<{ code?: string }>(res);
    expect(body.code).toBe("FORBIDDEN");
  });

  it("500 when the state file is missing and no cached snapshot exists (honest failure)", async () => {
    const user = await seedUser({ isPlatformAdmin: true });
    const token = await seedSessionFor(user.id);
    try {
      enterScratch();
      const res = await callRoute(GET, buildRequest("/api/mission"), {
        scopeHeaders: userHeaders(token),
      });
      expect(res.status).toBe(500);
    } finally {
      leaveScratch();
    }
  });

  it("200 happy path: full snapshot shape + no-store + honest release law", async () => {
    const user = await seedUser({ isPlatformAdmin: true });
    const token = await seedSessionFor(user.id);
    const res = await callRoute(GET, buildRequest("/api/mission"), {
      scopeHeaders: userHeaders(token),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await jsonOf<Snapshot>(res);

    expect(typeof body.product.name).toBe("string");
    expect(body.product.name.length).toBeGreaterThan(0);
    expect(typeof body.computedAt).toBe("string");
    expect(["ready", "blocked_critical", "blocked", "in_progress", "early"]).toContain(body.statusLineKey);

    // D28 release law surfaces the three conditions individually — end-to-end.
    const { releaseChecks, readyForRelease } = body;
    expect(typeof releaseChecks.allGatesPass).toBe("boolean");
    expect(typeof releaseChecks.noOpenProductionBlockers).toBe("boolean");
    expect(typeof releaseChecks.releaseApproved).toBe("boolean");
    expect(readyForRelease).toBe(
      releaseChecks.allGatesPass && releaseChecks.noOpenProductionBlockers && releaseChecks.releaseApproved,
    );

    // Four INDEPENDENT dimensions — never merged into one percentage.
    for (const dim of [body.summary.delivery, body.summary.verification, body.summary.readiness, body.summary.evidenceConfidence]) {
      expect(dim.percent).toBeGreaterThanOrEqual(0);
      expect(dim.percent).toBeLessThanOrEqual(100);
      expect(typeof dim.labelKey).toBe("string");
    }
    for (const v of Object.values(body.summary.counts)) expect(typeof v).toBe("number");

    expect(Array.isArray(body.blockers)).toBe(true);
    for (const b of body.blockers) {
      expect(typeof b.score).toBe("number");
      expect(typeof b.blocksProduction).toBe("boolean");
    }
    expect(body.areas.length).toBeGreaterThanOrEqual(1);
    for (const area of body.areas) {
      expect(typeof area.applies).toBe("boolean");
      expect(Array.isArray(area.milestones)).toBe(true);
    }
    expect(body.gates.length).toBeGreaterThanOrEqual(1);
    for (const g of body.gates) expect(["pass", "fail", "unverified"]).toContain(g.status);
    expect(body.drift).toHaveProperty("behind");
    expect(Array.isArray(body.history)).toBe(true);
    if (body.nextAction !== null) {
      expect(["critical", "high", "medium", "low"]).toContain(body.nextAction.severity);
      expect(body.nextAction.why.length).toBeGreaterThan(0);
    }
  });

  it("serves the TTL cache on an immediate second read (same computedAt)", async () => {
    const user = await seedUser({ isPlatformAdmin: true });
    const token = await seedSessionFor(user.id);
    const first = await callRoute(GET, buildRequest("/api/mission"), { scopeHeaders: userHeaders(token) });
    const a = await jsonOf<Snapshot>(first);
    const second = await callRoute(GET, buildRequest("/api/mission"), { scopeHeaders: userHeaders(token) });
    const b = await jsonOf<Snapshot>(second);
    expect(second.status).toBe(200);
    expect(b.computedAt).toBe(a.computedAt);
  });

  it("stale-cache fallback: unreadable state with a cached snapshot still serves 200", async () => {
    const user = await seedUser({ isPlatformAdmin: true });
    const token = await seedSessionFor(user.id);
    const before = await callRoute(GET, buildRequest("/api/mission"), { scopeHeaders: userHeaders(token) });
    const cached = await jsonOf<Snapshot>(before);
    try {
      enterScratch();
      const res = await callRoute(GET, buildRequest("/api/mission"), { scopeHeaders: userHeaders(token) });
      expect(res.status).toBe(200);
      const body = await jsonOf<Snapshot>(res);
      expect(body.computedAt).toBe(cached.computedAt);
    } finally {
      leaveScratch();
    }
  });
});

describe("isBookkeepingOnly — D28 exemption predicate (ISSUE-102)", () => {
  it("treats audit/ QA evidence screenshots as bookkeeping (false-drift fix)", () => {
    expect(isBookkeepingOnly(["audit/mission-100-widget-dark.png"])).toBe(true);
  });
  it("treats pure mission bookkeeping ranges as exempt", () => {
    expect(isBookkeepingOnly(["mission/state.json"])).toBe(true);
    expect(isBookkeepingOnly(["issues/closed/102-mission-stamp-exemption-route-tests.md", "docs/CHANGELOG.md"])).toBe(true);
    expect(isBookkeepingOnly(["AGENTS.md"])).toBe(true);
    expect(isBookkeepingOnly([".github/workflows/mission.yml"])).toBe(true);
    expect(isBookkeepingOnly(["mission/state.json", "audit/x.png", "docs/y.md"])).toBe(true);
  });
  it("never exempts code changes — the drift banner must come back", () => {
    expect(isBookkeepingOnly(["src/app/api/mission/route.ts"])).toBe(false);
    expect(isBookkeepingOnly(["tests/integration/mission-route.test.ts"])).toBe(false);
    expect(isBookkeepingOnly(["audit/a.png", "src/b.ts"])).toBe(false);
    expect(isBookkeepingOnly(["next.config.ts"])).toBe(false);
  });
  it("never exempts an empty range (defensive)", () => {
    expect(isBookkeepingOnly([])).toBe(false);
  });
});
