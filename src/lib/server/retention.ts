import "server-only";
import { db } from "@/lib/db";
import { logInfo } from "./logger";

/**
 * Data-retention sweeper — honors each org's `dataRetentionDays` setting
 * (90 | 180 | 365, set in org settings; the UI already promises automatic
 * deletion). PDPL-aligned: conversations, messages (cascade), leads,
 * appointment requests and CONTACTS carry customer PII and are deleted past
 * the cutoff; usage records past the cutoff are purged too (billing aggregates
 * are monthly, so anything 90+ days old is never re-read).
 *
 * NOT deleted (deliberate):
 * - AuditLog — compliance record, kept for the life of the tenant.
 * - Knowledge chunks/sources — business content, not customer PII.
 *
 * Audit r2 (DB-3): AnalyticsEvent and Notification ARE deleted per-org past
 * the cutoff — Notification rows embed contact PII (lead name/phone in the
 * escalation/lead titles), so they must not outlive the contacts they
 * describe; AnalyticsEvent is one+ row per chat turn and would grow
 * unbounded. Their aggregates in the analytics view are derived data.
 *
 * Global hygiene (independent of org settings): expired email tokens, expired
 * sessions, and PENDING invites past their 7-day expiry (deleted — their
 * accept path already rejects by expiresAt, and removal frees the
 * [orgId,email] unique slot so the admin can re-invite immediately).
 *
 * Idempotent and safe to run concurrently from multiple instances — deletes
 * are keyed by cutoff timestamps, so a duplicate run is a no-op.
 */

export interface SweepResult {
  conversations: number;
  leads: number;
  appointments: number;
  contacts: number;
  usageRecords: number;
  notifications: number;
  analyticsEvents: number;
  emailTokens: number;
  sessions: number;
  invitesExpired: number;
  jobsPruned: number;
  outboxPruned: number;
  durationMs: number;
}

let running: Promise<SweepResult> | null = null;

/** Serialized guard — overlapping triggers (timer + manual HTTP) wait, not race. */
export function runRetentionSweep(): Promise<SweepResult> {
  if (running) return running;
  running = sweep().finally(() => {
    running = null;
  });
  return running;
}

async function sweep(): Promise<SweepResult> {
  const started = Date.now();
  const result: SweepResult = {
    conversations: 0,
    leads: 0,
    appointments: 0,
    contacts: 0,
    usageRecords: 0,
    notifications: 0,
    analyticsEvents: 0,
    emailTokens: 0,
    sessions: 0,
    invitesExpired: 0,
    jobsPruned: 0,
    outboxPruned: 0,
    durationMs: 0,
  };

  // Per-org cutoffs (retention is tenant-configurable). Chunked per org so one
  // huge tenant can't lock the whole sweep — SQLite deletes are row-batched.
  const orgs = await db.organization.findMany({
    select: { id: true, dataRetentionDays: true },
  });
  for (const org of orgs) {
    const cutoff = new Date(Date.now() - org.dataRetentionDays * 24 * 3600 * 1000);
    // Conversations past retention: their messages cascade, leads/appointments
    // detach via SetNull — nothing else references them.
    const convs = await db.conversation.deleteMany({
      where: { orgId: org.id, lastMessageAt: { lt: cutoff } },
    });
    const leads = await db.lead.deleteMany({
      where: { orgId: org.id, createdAt: { lt: cutoff } },
    });
    const appts = await db.appointmentRequest.deleteMany({
      where: { orgId: org.id, createdAt: { lt: cutoff } },
    });
    // Contacts are the richest PII table (name/phone/email/visitorId) —
    // previously orphaned forever via SetNull once their conversations
    // expired. Deleting them also detaches any stragglers (SetNull).
    const contacts = await db.contact.deleteMany({
      where: { orgId: org.id, createdAt: { lt: cutoff } },
    });
    const usage = await db.usageRecord.deleteMany({
      where: { orgId: org.id, createdAt: { lt: cutoff } },
    });
    // Audit r2 (DB-3): PII-bearing notifications (lead name/phone in titles)
    // and the per-turn analytics stream follow the same cutoff.
    const notifs = await db.notification.deleteMany({
      where: { orgId: org.id, createdAt: { lt: cutoff } },
    });
    const analytics = await db.analyticsEvent.deleteMany({
      where: { orgId: org.id, occurredAt: { lt: cutoff } },
    });
    result.conversations += convs.count;
    result.leads += leads.count;
    result.appointments += appts.count;
    result.contacts += contacts.count;
    result.usageRecords += usage.count;
    result.notifications += notifs.count;
    result.analyticsEvents += analytics.count;
  }

  // Global hygiene — grace windows avoid racing legitimate in-flight flows.
  const tokens = await db.emailToken.deleteMany({
    where: { expiresAt: { lt: new Date(Date.now() - 7 * 24 * 3600 * 1000) } },
  });
  const sessions = await db.session.deleteMany({
    where: { expiresAt: { lt: new Date(Date.now() - 7 * 24 * 3600 * 1000) } },
  });
  const invites = await db.invite.deleteMany({
    where: { status: "PENDING", expiresAt: { lt: new Date() } },
  });
  result.emailTokens = tokens.count;
  result.sessions = sessions.count;
  result.invitesExpired = invites.count;

  // ISSUE-126 (D38): queue hygiene — completed jobs and delivered outbox
  // events are operational residue, not business data. DONE rows prune at
  // 7d; DEAD rows (the DLQ) are kept 30d for ops inspection; outbox rows
  // follow deliveredAt (set for delivered AND dead-lettered events).
  const DAY = 24 * 3600 * 1000;
  const jobsDone = await db.job.deleteMany({
    where: { status: "DONE", finishedAt: { lt: new Date(Date.now() - 7 * DAY) } },
  });
  const jobsDead = await db.job.deleteMany({
    where: { status: "DEAD", finishedAt: { lt: new Date(Date.now() - 30 * DAY) } },
  });
  const outbox = await db.outboxEvent.deleteMany({
    where: { deliveredAt: { lt: new Date(Date.now() - 7 * DAY) } },
  });
  result.jobsPruned = jobsDone.count + jobsDead.count;
  result.outboxPruned = outbox.count;

  result.durationMs = Date.now() - started;
  if (
    result.conversations ||
    result.leads ||
    result.appointments ||
    result.contacts ||
    result.usageRecords ||
    result.notifications ||
    result.analyticsEvents ||
    result.emailTokens ||
    result.sessions ||
    result.invitesExpired ||
    result.jobsPruned ||
    result.outboxPruned
  ) {
    logInfo("[retention] sweep", { result });
  }
  return result;
}
