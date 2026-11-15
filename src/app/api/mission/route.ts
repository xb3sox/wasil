import { readFile } from "node:fs/promises";
import path from "node:path";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireUser } from "@/lib/server/guard";
import { logWarn } from "@/lib/server/logger";
import { MissionState } from "@/lib/mission/schema";
import { computeSnapshot } from "@/lib/mission/compute";
import type { MissionSnapshot } from "@/lib/mission/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/mission — Mission Control snapshot (ISSUE-098 / D27).
 *
 * Source of truth: `mission/state.json` (repo-versioned; shipped into the
 * standalone artifact via next.config.ts outputFileTracingIncludes — dev and
 * production artifact read the same file). Validated with the shared zod
 * schema; a malformed state file must never reach the UI as "truth" (a 500
 * with requestId is more honest than stale confidence).
 *
 * Auth: requireUser — operator/engineering data, any console role may view;
 * nothing here is tenant PII. Mutations never happen through this route
 * (state changes go through the repo via the agent contract, then reconcile).
 *
 * Cache: 15s in-memory TTL — reconcile-driven changes land fast while the
 * file is parsed at most once per TTL window (cheap zod parse, small file).
 */
const READ_TTL_MS = 15_000;
let cache: { snapshot: MissionSnapshot; at: number } | null = null;

const CANDIDATES = ["mission/state.json", "../mission/state.json"];

async function loadState(): Promise<MissionState> {
  let lastErr: unknown = new Error("mission/state.json not found");
  for (const candidate of CANDIDATES) {
    try {
      const raw = await readFile(path.resolve(process.cwd(), candidate), "utf8");
      return MissionState.parse(JSON.parse(raw));
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

export async function GET() {
  try {
    await requireUser();
    const now = Date.now();
    if (!cache || now - cache.at > READ_TTL_MS) {
      const state = await loadState();
      cache = { snapshot: computeSnapshot(state), at: now };
    }
    return await jsonOk(cache.snapshot);
  } catch (err) {
    // A stale cache entry is still better than a blank panel when the file is
    // momentarily unreadable (deploy swaps) — serve it with a warn.
    if (cache && !(err instanceof Error && err.message.includes("not found"))) {
      logWarn("[mission] state read failed, serving cached snapshot", { err });
      return await jsonOk(cache.snapshot);
    }
    return await handleApiError(err);
  }
}
