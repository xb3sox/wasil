import { readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { requirePlatformAdmin } from "@/lib/server/guard";
import { logWarn } from "@/lib/server/logger";
import { MissionState } from "@/lib/mission/schema";
import { computeSnapshot } from "@/lib/mission/compute";
import type { MissionSnapshot } from "@/lib/mission/schema";

const execFileAsync = promisify(execFile);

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
 * Auth: requirePlatformAdmin — ISSUE-110 phase 2 tightened D27's original
 * "any console role may view" to platform staff only: the snapshot carries
 * delivery/verification internals and blocker economics that are Wasil
 * operations data, not tenant-facing information. Workspace users get 403.
 * Mutations never happen through this route (state changes go through the
 * repo via the agent contract, then reconcile).
 *
 * Cache: 15s in-memory TTL — reconcile-driven changes land fast while the
 * file is parsed at most once per TTL window (cheap zod parse, small file).
 *
 * Stamp drift (ISSUE-099 / D28): when git is available (dev/repo checkout) the
 * current HEAD is injected into the snapshot so the UI can report honestly
 * that the verification stamp lags the code. No git (standalone artifact) ⇒
 * no drift report — absence is never faked as "fresh".
 *
 * Bookkeeping-only exemption (D28): commits between the stamp and HEAD that
 * change NOTHING but mission bookkeeping (mission/, issues/, docs/, audit/
 * QA evidence screenshots, AGENTS.md, the mission workflow) do not touch
 * code and therefore do not invalidate code verification — they do not
 * count as drift. Any change to src/, tests/, config, or anything else in
 * the range restores the banner. (ISSUE-102: audit/ screenshots are evidence
 * artifacts — a screenshot-only commit used to raise a false drift banner.)
 */
const READ_TTL_MS = 15_000;
const NO_STORE = { headers: { "Cache-Control": "no-store" } } as const;
export const BOOKKEEPING_PATH =
  /^(mission\/|issues\/|docs\/|audit\/|AGENTS\.md$|\.github\/workflows\/mission\.yml$)/;

/**
 * Pure predicate (exported for tests): every changed file in the stamp→HEAD
 * range is mission bookkeeping. Empty range never counts (defensive).
 */
export function isBookkeepingOnly(changed: string[]): boolean {
  return changed.length > 0 && changed.every((f) => BOOKKEEPING_PATH.test(f));
}
let cache: { snapshot: MissionSnapshot; at: number } | null = null;

const CANDIDATES = ["mission/state.json", "../mission/state.json"];

/**
 * Short HEAD sha + whether the stamp→HEAD range is bookkeeping-only.
 * `bookkeepingOnly` ⇒ the caller omits headCommit so compute reports no drift
 * (the stamp still verifies the code, because no code changed in between).
 */
async function headInfo(stamp?: string): Promise<{ sha?: string; bookkeepingOnly: boolean }> {
  try {
    const { stdout } = await execFileAsync("git", ["rev-parse", "--short", "HEAD"], { timeout: 2_000 });
    const sha = stdout.trim();
    if (!/^[0-9a-f]{7,40}$/.test(sha)) return { bookkeepingOnly: false };
    if (!stamp || stamp === sha) return { sha, bookkeepingOnly: false };
    const { stdout: files } = await execFileAsync("git", ["diff", "--name-only", `${stamp}..${sha}`], { timeout: 2_000 });
    return { sha, bookkeepingOnly: isBookkeepingOnly(files.split("\n").filter(Boolean)) };
  } catch {
    return { bookkeepingOnly: false };
  }
}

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
    await requirePlatformAdmin();
    const now = Date.now();
    if (!cache || now - cache.at > READ_TTL_MS) {
      const state = await loadState();
      const { sha, bookkeepingOnly } = await headInfo(state.product.commit);
      cache = {
        snapshot: computeSnapshot(state, new Date(), { headCommit: bookkeepingOnly ? undefined : sha }),
        at: now,
      };
    }
    return await jsonOk(cache.snapshot, NO_STORE);
  } catch (err) {
    // A stale cache entry is still better than a blank panel when the file is
    // momentarily unreadable (deploy swaps) — serve it with a warn.
    if (cache && !(err instanceof Error && err.message.includes("not found"))) {
      logWarn("[mission] state read failed, serving cached snapshot", { err });
      return await jsonOk(cache.snapshot, NO_STORE);
    }
    return await handleApiError(err);
  }
}
