import { handleApiError, jsonOk } from "@/lib/server/http";
import { requirePlatformAdmin } from "@/lib/server/guard";
import { db } from "@/lib/db";
import type { PlatformFunnels } from "@/lib/types";

/**
 * GET /api/platform/funnels — Wasil-staff growth funnels (ISSUE-110 phase 7).
 *
 * Cross-org, lifetime, DISTINCT-org counts per funnel step, demo orgs excluded
 * (their seeded rows would otherwise inflate every step). Each funnel is a
 * step-count chain — a full temporal cohort (step 2 only for orgs that passed
 * step 1 first) needs event-window joins that SQLite handles poorly at this
 * stage; step counts are the honest, cheap first version and match how the
 * events are emitted (first_* events are one-per-org by construction).
 *
 * Not org-scoped; requires User.isPlatformAdmin (same guard as /api/platform/*).
 */
export async function GET() {
  try {
    await requirePlatformAdmin();

    const demoOrgs = await db.organization.findMany({ where: { isDemo: true }, select: { id: true } });
    const demoIds = demoOrgs.map((o) => o.id);

    // Every event we funnel over — one query, distinct-org counts in JS.
    const EVENT_TYPES = [
      "signup_completed",
      "first_source_added",
      "first_grounded_answer",
      "agent_published",
      "first_live_conversation",
      "handoff_requested",
      "handoff_accepted",
      "handoff_completed",
      "upgrade_completed",
    ];
    const rows = await db.analyticsEvent.findMany({
      where: { eventType: { in: EVENT_TYPES }, ...(demoIds.length > 0 ? { orgId: { notIn: demoIds } } : {}) },
      select: { orgId: true, eventType: true },
    });
    const orgsByEvent = new Map<string, Set<string>>();
    for (const r of rows) {
      let set = orgsByEvent.get(r.eventType);
      if (!set) {
        set = new Set();
        orgsByEvent.set(r.eventType, set);
      }
      set.add(r.orgId);
    }
    const orgCount = (event: string) => orgsByEvent.get(event)?.size ?? 0;

    const payload: PlatformFunnels = {
      generatedAt: new Date().toISOString(),
      funnels: [
        {
          id: "signup_to_grounded_answer",
          label: "Signup → first grounded answer",
          steps: [
            { event: "signup_completed", orgs: orgCount("signup_completed") },
            { event: "first_source_added", orgs: orgCount("first_source_added") },
            { event: "first_grounded_answer", orgs: orgCount("first_grounded_answer") },
          ],
        },
        {
          id: "grounded_answer_to_publish",
          label: "Grounded answer → publish",
          steps: [
            { event: "first_grounded_answer", orgs: orgCount("first_grounded_answer") },
            { event: "agent_published", orgs: orgCount("agent_published") },
          ],
        },
        {
          id: "publish_to_first_conversation",
          label: "Publish → first customer conversation",
          steps: [
            { event: "agent_published", orgs: orgCount("agent_published") },
            { event: "first_live_conversation", orgs: orgCount("first_live_conversation") },
          ],
        },
        {
          id: "handoff_response",
          label: "Handoff request → staff response",
          steps: [
            { event: "handoff_requested", orgs: orgCount("handoff_requested") },
            { event: "handoff_accepted", orgs: orgCount("handoff_accepted") },
            { event: "handoff_completed", orgs: orgCount("handoff_completed") },
          ],
        },
        {
          id: "trial_to_paid",
          label: "Trial → paid activation",
          steps: [
            { event: "signup_completed", orgs: orgCount("signup_completed") },
            { event: "upgrade_completed", orgs: orgCount("upgrade_completed") },
          ],
        },
      ],
      unavailable: [
        {
          id: "visit_to_signup",
          reason: "NO_VISIT_INSTRUMENTATION",
          // Honest gap (ISSUE-110 phase 7): the marketing site has no analytics
          // beacon, so "visit" has no server-observable moment. Landing this
          // funnel needs a client-side visit event — external follow-up, not
          // fabricated data.
        },
      ],
    };
    return jsonOk(payload);
  } catch (e) {
    return handleApiError(e);
  }
}
