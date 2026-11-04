import { handleApiError, jsonOk } from "@/lib/server/http";
import { requirePlatformAdmin } from "@/lib/server/guard";
import { currentPeriodStart } from "@/lib/server/usage";
import { db } from "@/lib/db";
import type { PlatformAuditRow, PlatformOverview, PlatformTenant } from "@/lib/types";

/**
 * GET /api/platform/overview — Wasil-staff operational snapshot:
 * platform-wide KPIs, every tenant with its usage, and the latest audit
 * events across orgs. Not org-scoped; requires User.isPlatformAdmin.
 */
export async function GET() {
  try {
    await requirePlatformAdmin();
    const periodStart = currentPeriodStart();
    const cutoff30 = new Date(Date.now() - 30 * 24 * 3600 * 1000);

    const [orgs, users, agents, convs30, msgs30, msgAgg] = await Promise.all([
      db.organization.findMany({
        select: {
          id: true, name: true, slug: true, plan: true, suspendedAt: true,
          trialEndsAt: true, isDemo: true, createdAt: true,
          _count: { select: { memberships: true, agents: true } },
        },
      }),
      db.user.count(),
      db.agent.count({ where: { status: { not: "ARCHIVED" } } }),
      db.conversation.count({ where: { createdAt: { gte: cutoff30 } } }),
      db.message.count({ where: { createdAt: { gte: cutoff30 } } }),
      db.usageRecord.aggregate({
        where: { createdAt: { gte: periodStart } },
        _sum: { billableUnits: true },
      }),
    ]);

    // Per-tenant 30-day message volume — one grouped query, mapped in memory.
    const perOrgMsgs = await db.message.groupBy({
      by: ["orgId"],
      where: { createdAt: { gte: cutoff30 } },
      _count: { _all: true },
    });
    const msgMap = new Map(perOrgMsgs.map((r) => [r.orgId, r._count._all]));

    const tenants: PlatformTenant[] = orgs
      .map((o) => ({
        id: o.id,
        name: o.name,
        slug: o.slug,
        plan: o.plan,
        suspendedAt: o.suspendedAt?.toISOString() ?? null,
        trialEndsAt: o.trialEndsAt?.toISOString() ?? null,
        isDemo: o.isDemo,
        createdAt: o.createdAt.toISOString(),
        members: o._count.memberships,
        agents: o._count.agents,
        messages30d: msgMap.get(o.id) ?? 0,
      }))
      .sort((a, b) => {
        if (a.isDemo !== b.isDemo) return a.isDemo ? 1 : -1; // demo tenant sinks to the bottom
        return b.createdAt.localeCompare(a.createdAt); // newest first
      });

    const auditRows = await db.auditEvent.findMany({
      orderBy: { occurredAt: "desc" },
      take: 30,
      select: { id: true, action: true, actorRef: true, occurredAt: true, org: { select: { name: true } } },
    });
    const recentAudit: PlatformAuditRow[] = auditRows.map((a) => ({
      id: a.id,
      action: a.action,
      actorRef: a.actorRef,
      orgName: a.org?.name ?? null,
      createdAt: a.occurredAt.toISOString(),
    }));

    const out: PlatformOverview = {
      kpis: {
        orgs: orgs.length,
        users,
        agents,
        conversations30d: convs30,
        messages30d: msgs30,
        suspended: orgs.filter((o) => o.suspendedAt).length,
        trialing: orgs.filter((o) => o.plan === "TRIAL" && (!o.trialEndsAt || o.trialEndsAt.getTime() > Date.now())).length,
      },
      tenants,
      recentAudit,
    };
    void msgAgg; // monthly billable units kept for future billing KPIs
    return jsonOk(out);
  } catch (err) {
    return handleApiError(err);
  }
}
