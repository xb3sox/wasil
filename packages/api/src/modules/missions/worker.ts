/**
 * Mission worker pass (issue #533), run by the worker's mission loop on the
 * existing `SKIP LOCKED` worker (ADR-008; the durable engine of ADR-013 is
 * not needed for this: each contact's whole state is its row).
 *
 * Each pass:
 * 1. starts new missions: resolves the segment into one row per contact with
 *    a phone (opted-out contacts are recorded `opted_out`, never messaged);
 * 2. claims due contacts (`next_action_at <= now`) with SKIP LOCKED and a
 *    short lease, and for each one, in order:
 *    - opted out on the number -> `opted_out` (the outbox checks again);
 *    - a customer reply the model has not judged -> the model judges it
 *      against the goal: `goal_reached`, `declined`, `opted_out` (an
 *      explicit request to stop all messages, recorded as a WhatsApp
 *      opt-out on the number, issue #653), or the next follow-up after the
 *      thread has been quiet for `followUpAfterHours`;
 *    - all follow-ups sent and none answered in time -> `limit_reached`;
 *    - quiet hours -> wait for their end;
 *    - otherwise the next message: a model draft inside the 24h window, the
 *      mission's approved template outside it; held for staff approval when
 *      the approval rule says so; else queued in the WhatsApp outbox's bulk
 *      lane (customer replies go first);
 * 3. completes missions with no contact left to follow up.
 *
 * Idempotent: a send commits the message, its outbox job and the contact's
 * attempt counter in one transaction, guarded by the counter it read, so a
 * crash, a retry or a second worker never sends the same follow-up twice.
 * Model calls are metered and skipped over the workspace's AI spend cap.
 * Every write is also guarded by the claim's lease, so a reply that arrives
 * mid-pass (which reschedules the row) wins over the pass. Every time
 * comparison uses the injected clock, so tests run on a fake clock.
 */
import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lte,
  max,
  sql,
} from "@workspace/db";
import {
  aiCostEvent,
  channelConnection,
  contact,
  contactSegment,
  conversation,
  message,
  mission,
  missionContact,
  whatsappOptOut,
  whatsappTemplate,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";

import { checkWorkspaceSpendCap } from "../abuse/service";
import { aiConfig, resolveLanguageModel } from "../ai/provider";
import { recordAuditEvent } from "../audit/service";
import { calculateModelCostUsd } from "../chat/model-gateway";
import { contactFilterSql } from "../contacts/filters";
import { classifyOptKeyword, recordOptOut } from "../whatsapp/opt-out";
import { sendWhatsAppMessage } from "../whatsapp/outbox";
import {
  DEFAULT_SEND_LIMITS,
  lockWhatsAppSends,
  whatsAppSendAllowance,
} from "../whatsapp/send-allowance";
import { consentTimeOf } from "../whatsapp/service";
import { renderTemplateBody } from "../whatsapp/templates";
import { findOrCreateWhatsAppThread } from "../whatsapp/thread";
import { isServiceWindowOpen, whatsappThreadKey } from "../whatsapp/window";
import { draftMissionFollowUp, judgeMissionGoal } from "./ai";
import { isMissionsEnabled } from "./enabled";
import { nextSendTime } from "./quiet-hours";
import { MISSION_SEND_BY_MS } from "./send-guard";
import { recallMissionSends, stopOpenContacts } from "./service";

import type { TranscriptLine } from "../analysis/extract";
import type { AuditTx } from "../audit/service";
import type { SendLimits } from "../whatsapp/send-allowance";
import type { MissionAiUsage, MissionJudgment } from "./ai";
import type { SQL } from "@workspace/db";
import type { LanguageModel } from "ai";

type MissionRow = typeof mission.$inferSelect;
type ContactRow = typeof missionContact.$inferSelect;

const HOUR_MS = 60 * 60_000;
/** A claimed contact is someone else's to retry after this. */
const LEASE_MS = 15 * 60_000;
/** A failed reply judgment is tried again this much later. */
const JUDGE_RETRY_MS = 15 * 60_000;
/** Over the AI spend cap: look again this much later. */
const SPEND_CAP_RETRY_MS = HOUR_MS;
const MISSIONS_PER_PASS = 10;
/** Small: each contact may take two model calls inside the lease. */
export const MISSION_BATCH_SIZE = 10;
const TRANSCRIPT_MESSAGES = 30;

/** Judgments that may fail in a row before the contact is stopped. */
export const MAX_JUDGE_FAILURES = 3;
/** A full number (throttle or messaging limit): try again this much later. */
const THROTTLE_RETRY_MS = 60_000;
/** Free text only while the 24h window stays open at least this long. */
const WINDOW_MARGIN_MS = 30 * 60_000;

export { isMissionsEnabled };

export interface MissionPassOptions {
  /** Only this workspace (tests, scoped workers). */
  workspaceId?: string;
  /** The pass's clock; default: now. */
  now?: Date;
  /** The model to call; default: the platform utility model. */
  model?: LanguageModel;
  /** The model name metered; default: the platform utility model's. */
  modelName?: string;
  batchSize?: number;
  /** Per-number throttle, shared with campaigns. */
  limits?: Partial<SendLimits>;
}

export interface MissionPassResult {
  started: number;
  claimed: number;
  sent: number;
  drafted: number;
  judged: number;
  /** Contacts that reached a final status this pass. */
  finished: number;
  deferred: number;
  failed: number;
  completed: number;
}

type ContactOutcome =
  | "sent"
  | "drafted"
  | "judged"
  | "finished"
  | "deferred"
  | "failed"
  | "waiting";

interface PassContext {
  /** The time this contact's processing started. */
  now: Date;
  /** The current time (the injected one in tests). */
  clock: () => Date;
  model: () => LanguageModel;
  modelName: string;
  limits: SendLimits;
}

export async function runMissionPass(
  options: MissionPassOptions = {},
): Promise<MissionPassResult> {
  const clock = () => options.now ?? new Date();
  const now = clock();
  const modelName = options.modelName ?? aiConfig.utilityModel;
  const ctx: PassContext = {
    now,
    clock,
    modelName,
    model: () => options.model ?? resolveLanguageModel(modelName),
    limits: { ...DEFAULT_SEND_LIMITS, ...options.limits },
  };
  const result: MissionPassResult = {
    started: 0,
    claimed: 0,
    sent: 0,
    drafted: 0,
    judged: 0,
    finished: 0,
    deferred: 0,
    failed: 0,
    completed: 0,
  };

  for (let i = 0; i < MISSIONS_PER_PASS; i += 1) {
    const started = await startNextMission(options.workspaceId, now);
    if (!started) break;
    result.started += 1;
  }

  const claimed = await claimDueContacts(
    options.workspaceId,
    now,
    options.batchSize ?? MISSION_BATCH_SIZE,
  );
  result.claimed = claimed.length;
  for (const row of claimed) {
    try {
      const outcome = await processContact(row, { ...ctx, now: clock() });
      if (outcome !== "waiting") result[outcome] += 1;
    } catch (error) {
      // The lease expires and a later pass tries again.
      result.failed += 1;
      logger.error(
        { errorName: error instanceof Error ? error.name : "Error" },
        "Mission contact could not be processed",
      );
    }
  }

  result.completed = await completeFinishedMissions(options.workspaceId, now);
  return result;
}

// ---------------------------------------------------------------------------
// Start, claim, complete
// ---------------------------------------------------------------------------

async function findLiveConnection(tx: AuditTx | typeof db, row: MissionRow) {
  const [conn] = await tx
    .select({
      id: channelConnection.id,
      workspaceId: channelConnection.workspaceId,
      agentId: channelConnection.agentId,
      status: channelConnection.status,
      messagingLimit: channelConnection.messagingLimit,
    })
    .from(channelConnection)
    .where(
      and(
        eq(channelConnection.id, row.connectionId),
        eq(channelConnection.workspaceId, row.workspaceId),
        eq(channelConnection.type, "whatsapp"),
      ),
    )
    .limit(1);
  return conn && conn.status !== "disabled" ? conn : null;
}

type LiveConnection = NonNullable<
  Awaited<ReturnType<typeof findLiveConnection>>
>;

async function failMission(parent: MissionRow, reason: string, now: Date) {
  await db.transaction(async (tx) => {
    const failed = await tx
      .update(mission)
      .set({ status: "failed", statusReason: reason, completedAt: now })
      .where(and(eq(mission.id, parent.id), eq(mission.status, "running")))
      .returning({ id: mission.id });
    if (failed.length === 0) return;
    await stopOpenContacts(
      tx,
      { workspaceId: parent.workspaceId, missionId: parent.id },
      reason,
    );
    await recordAuditEvent(
      {
        workspaceId: parent.workspaceId,
        actorType: "system",
        action: "mission.failed",
        resourceType: "mission",
        resourceId: parent.id,
        diff: { reason },
      },
      tx,
    );
  });
}

/** A pass time as a UTC `timestamp` (the schema stores UTC, no zone). */
const utc = (at: Date) =>
  sql`(${at.toISOString()}::timestamptz at time zone 'utc')`;

/** The contact declined some mission on this number (do not contact). */
const declinedSql = (
  workspaceId: string,
  connectionId: string,
  contactId: SQL | string,
) => sql`exists (select 1 from ${missionContact} mcd
  join ${mission} md on md.id = mcd.mission_id
  where mcd.workspace_id = ${workspaceId} and mcd.contact_id = ${contactId}
    and md.connection_id = ${connectionId} and mcd.status = 'declined')`;

const optedOutSql = (workspaceId: string, connectionId: string) =>
  sql`exists (select 1 from ${whatsappOptOut} where ${and(
    eq(whatsappOptOut.workspaceId, workspaceId),
    eq(whatsappOptOut.connectionId, connectionId),
    eq(whatsappOptOut.contactId, contact.id),
    eq(whatsappOptOut.optedOut, true),
  )})`;

/** Resolves one new mission's segment into contact rows, due now. */
async function startNextMission(
  workspaceId: string | undefined,
  now: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(mission)
      .where(
        and(
          eq(mission.status, "running"),
          isNull(mission.startedAt),
          workspaceId ? eq(mission.workspaceId, workspaceId) : undefined,
        ),
      )
      .orderBy(asc(mission.createdAt), asc(mission.id))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!row) return false;

    const conn = await findLiveConnection(tx, row);
    const [segment] = row.segmentId
      ? await tx
          .select({ filter: contactSegment.filter })
          .from(contactSegment)
          .where(
            and(
              eq(contactSegment.id, row.segmentId),
              eq(contactSegment.workspaceId, row.workspaceId),
            ),
          )
          .limit(1)
      : [];
    if (!conn || !segment) {
      await tx
        .update(mission)
        .set({
          status: "failed",
          statusReason: conn ? "segment_deleted" : "connection_disabled",
          startedAt: now,
          completedAt: now,
        })
        .where(eq(mission.id, row.id));
      return true;
    }

    const optedOut = optedOutSql(row.workspaceId, conn.id);
    // A contact who declined a mission on this number is not asked again,
    // and one already followed up by another running mission waits for it.
    const declined = declinedSql(row.workspaceId, conn.id, sql`${contact.id}`);
    const busy = sql`exists (select 1 from ${missionContact} mc2
      join ${mission} m2 on m2.id = mc2.mission_id
      where mc2.workspace_id = ${row.workspaceId} and mc2.contact_id = ${contact.id}
        and m2.connection_id = ${conn.id} and m2.status = 'running' and m2.id <> ${row.id}
        and mc2.status in ('active', 'awaiting_approval'))`;
    const members = and(
      eq(contact.workspaceId, row.workspaceId),
      isNotNull(contact.phone),
      contactFilterSql(row.workspaceId, segment.filter),
    );
    const inserted = await tx.execute<{ status: string }>(sql`
      insert into ${missionContact} (id, workspace_id, mission_id, contact_id, status, status_reason, next_action_at, evaluated_at, completed_at)
      select replace(gen_random_uuid()::text, '-', ''), ${row.workspaceId}, ${row.id}, ${contact.id},
        case when ${optedOut} then 'opted_out'::mission_contact_status
          when ${declined} or ${busy} then 'skipped'::mission_contact_status
          else 'active'::mission_contact_status end,
        case when ${optedOut} then 'contact_opted_out'
          when ${declined} then 'contact_declined'
          when ${busy} then 'in_other_mission' end,
        ${utc(now)}, ${utc(now)},
        case when ${optedOut} or ${declined} or ${busy} then ${utc(now)} end
      from ${contact}
      where ${members}
      on conflict (mission_id, contact_id) do nothing
      returning status
    `);
    await tx
      .update(mission)
      .set({ startedAt: now, contactCount: inserted.length })
      .where(eq(mission.id, row.id));
    await recordAuditEvent(
      {
        workspaceId: row.workspaceId,
        actorType: "system",
        action: "mission.started",
        resourceType: "mission",
        resourceId: row.id,
        diff: {
          contacts: inserted.length,
          optedOut: inserted.filter((r) => r.status === "opted_out").length,
        },
      },
      tx,
    );
    return true;
  });
}

/** Leases a batch of due contacts of started, running missions. */
async function claimDueContacts(
  workspaceId: string | undefined,
  now: Date,
  limit: number,
): Promise<ContactRow[]> {
  return db.transaction(async (tx) => {
    const due = await tx
      .select({ row: missionContact })
      .from(missionContact)
      .innerJoin(mission, eq(mission.id, missionContact.missionId))
      .where(
        and(
          eq(missionContact.status, "active"),
          lte(missionContact.nextActionAt, now),
          eq(mission.status, "running"),
          isNotNull(mission.startedAt),
          workspaceId ? eq(missionContact.workspaceId, workspaceId) : undefined,
        ),
      )
      .orderBy(asc(missionContact.nextActionAt), asc(missionContact.id))
      .limit(limit)
      .for("update", { of: missionContact, skipLocked: true });
    if (due.length === 0) return [];
    const lease = new Date(now.getTime() + LEASE_MS);
    await tx
      .update(missionContact)
      .set({ nextActionAt: lease })
      .where(
        inArray(
          missionContact.id,
          due.map(({ row }) => row.id),
        ),
      );
    return due.map(({ row }) => ({ ...row, nextActionAt: lease }));
  });
}

async function completeFinishedMissions(
  workspaceId: string | undefined,
  now: Date,
): Promise<number> {
  const done = await db
    .update(mission)
    .set({ status: "completed", completedAt: now })
    .where(
      and(
        eq(mission.status, "running"),
        isNotNull(mission.startedAt),
        workspaceId ? eq(mission.workspaceId, workspaceId) : undefined,
        sql`not exists (select 1 from ${missionContact} where ${missionContact.missionId} = ${mission.id} and ${missionContact.status} in ('active', 'awaiting_approval'))`,
      ),
    )
    .returning({ id: mission.id });
  return done.length;
}

// ---------------------------------------------------------------------------
// One contact
// ---------------------------------------------------------------------------

/**
 * Updates the claimed row only if nobody changed it since the claim: still
 * active, same attempt count and still holding the lease (a reply, an
 * approval or another worker's claim moves `next_action_at`).
 */
async function updateClaimed(
  row: ContactRow,
  set: Partial<typeof missionContact.$inferInsert>,
  executor: AuditTx | typeof db = db,
): Promise<boolean> {
  const updated = await executor
    .update(missionContact)
    .set(set)
    .where(
      and(
        eq(missionContact.id, row.id),
        eq(missionContact.status, "active"),
        eq(missionContact.attempts, row.attempts),
        eq(missionContact.nextActionAt, row.nextActionAt),
      ),
    )
    .returning({ id: missionContact.id });
  return updated.length > 0;
}

/** A final status; the contact's sends still in the outbox are withdrawn. */
async function finish(
  row: ContactRow,
  now: Date,
  status: ContactRow["status"],
  reason: string | null = null,
): Promise<ContactOutcome> {
  await db.transaction(async (tx) => {
    const ended = await updateClaimed(
      row,
      {
        status,
        statusReason: reason,
        draftKind: null,
        draftText: null,
        draftApproved: false,
        completedAt: now,
      },
      tx,
    );
    if (ended) {
      await recallMissionSends(tx, {
        workspaceId: row.workspaceId,
        missionId: row.missionId,
        contactId: row.contactId,
      });
    }
  });
  return "finished";
}

const later = (row: ContactRow, at: Date) =>
  updateClaimed(row, { nextActionAt: at });

async function processContact(
  row: ContactRow,
  ctx: PassContext,
): Promise<ContactOutcome> {
  const { now } = ctx;
  const [parent] = await db
    .select()
    .from(mission)
    .where(
      and(
        eq(mission.id, row.missionId),
        eq(mission.workspaceId, row.workspaceId),
      ),
    )
    .limit(1);
  if (!parent || parent.status !== "running") return "waiting";

  const conn = await findLiveConnection(db, parent);
  if (!conn) {
    await failMission(parent, "connection_disabled", now);
    return "finished";
  }
  const template = await liveTemplate(parent, conn.id);
  if (!template) {
    await failMission(parent, "template_unavailable", now);
    return "finished";
  }

  const [person] = await db
    .select({ phone: contact.phone })
    .from(contact)
    .where(
      and(
        eq(contact.id, row.contactId),
        eq(contact.workspaceId, row.workspaceId),
      ),
    )
    .limit(1);
  if (!person?.phone) return finish(row, now, "skipped", "no_phone");
  if (await isOptedOut(row, conn.id)) {
    return finish(row, now, "opted_out", "contact_opted_out");
  }
  const [declinedElsewhere] = await db.execute<{ declined: boolean }>(
    sql`select ${declinedSql(row.workspaceId, conn.id, row.contactId)} as declined`,
  );
  if (declinedElsewhere?.declined) {
    return finish(row, now, "skipped", "contact_declined");
  }

  const threadKey = whatsappThreadKey(conn.id, row.contactId);
  const activity = await threadActivity(row.workspaceId, threadKey);
  const followUpMs = parent.followUpAfterHours * HOUR_MS;

  // 1. A reply nobody judged yet.
  if (
    activity.lastInboundAt &&
    (!row.evaluatedAt || activity.lastInboundAt > row.evaluatedAt)
  ) {
    const { verdict, reply } = await judgeReply(row, parent, threadKey, ctx);
    // A START (or STOP) keyword is the customer's own latest word on
    // consent: the model never overrides it with an opt-out.
    const judged =
      verdict === "opt_out" && reply && classifyOptKeyword(reply.content)
        ? "open"
        : verdict;
    if (judged === "deferred") {
      await later(row, new Date(now.getTime() + SPEND_CAP_RETRY_MS));
      return "deferred";
    }
    // The model call failed: judge this reply again later, never skip it,
    // and stop the contact after a few failures in a row.
    if (judged === "failed") {
      if (row.judgeFailures + 1 >= MAX_JUDGE_FAILURES) {
        await finish(row, now, "stopped", "judge_failed");
        return "failed";
      }
      await updateClaimed(row, {
        judgeFailures: row.judgeFailures + 1,
        nextActionAt: new Date(now.getTime() + JUDGE_RETRY_MS),
      });
      return "failed";
    }
    if (judged === "reached") return finish(row, now, "goal_reached");
    if (judged === "declined") return finish(row, now, "declined");
    if (judged === "opt_out") {
      // An explicit "stop messaging me" blocks campaigns too, stamped with
      // the judged message's own time: a START at or after it wins.
      if (reply) {
        await recordOptOut({
          workspaceId: row.workspaceId,
          connectionId: conn.id,
          contactId: row.contactId,
          messageId: reply.id,
          eventAt: consentTimeOf(reply),
          optedOut: true,
          source: { kind: "mission", missionId: row.missionId },
        });
      }
      return finish(row, now, "opted_out", "contact_opted_out");
    }
    const quietSince = activity.lastMessageAt ?? activity.lastInboundAt;
    await updateClaimed(row, {
      evaluatedAt: activity.lastInboundAt,
      judgeFailures: 0,
      draftKind: null,
      draftText: null,
      draftApproved: false,
      // Nothing sent yet: the opening message stays due.
      nextActionAt:
        row.attempts === 0
          ? now
          : new Date(
              Math.max(quietSince.getTime() + followUpMs, now.getTime()),
            ),
    });
    return "judged";
  }

  // 2. Every follow-up went out and the wait after the last one is over.
  if (row.attempts >= parent.maxAttempts) {
    return finish(row, now, "limit_reached");
  }

  // 3. The thread is still busy (staff or the AI talking): wait for quiet.
  if (row.attempts > 0 && activity.lastMessageAt) {
    const quietAt = new Date(activity.lastMessageAt.getTime() + followUpMs);
    if (quietAt > now && !row.draftApproved) {
      await later(row, quietAt);
      return "waiting";
    }
  }

  // 4. Quiet hours.
  const sendAt = nextSendTime(now, {
    start: parent.quietStart,
    end: parent.quietEnd,
    timeZone: parent.timezone,
  });
  if (sendAt > now) {
    await later(row, sendAt);
    return "waiting";
  }

  // 5. The next message.
  // Free text only with time to spare: the bulk lane may hold it a while.
  const windowOpen = isServiceWindowOpen(
    activity.lastInboundAt,
    new Date(now.getTime() + WINDOW_MARGIN_MS),
  );
  let kind: "template" | "text";
  let text: string;
  if (row.draftApproved && row.draftKind && row.draftText) {
    if (row.draftKind === "text" && !windowOpen) {
      // The window closed while it waited: draft again (as a template).
      await updateClaimed(row, {
        draftKind: null,
        draftText: null,
        draftApproved: false,
        nextActionAt: now,
      });
      return "waiting";
    }
    kind = row.draftKind;
    text = row.draftText;
  } else {
    kind = "template";
    text = renderTemplateBody(template.bodyText, parent.parameters);
    // The opening message is always the owner's approved template.
    if (windowOpen && row.attempts > 0) {
      const draft = await draftReply(row, parent, threadKey, ctx);
      if (draft.deferred) {
        await later(row, new Date(now.getTime() + SPEND_CAP_RETRY_MS));
        return "deferred";
      }
      // A failed draft falls back to the template.
      if (draft.text) {
        kind = "text";
        text = draft.text;
      }
    }
    const needsApproval =
      parent.approval === "all" ||
      (parent.approval === "ai_drafts" && kind === "text");
    if (needsApproval) {
      await updateClaimed(row, {
        status: "awaiting_approval",
        draftKind: kind,
        draftText: text,
        draftApproved: false,
      });
      return "drafted";
    }
  }

  return sendFollowUp(row, parent, conn, template, kind, text, ctx);
}

async function liveTemplate(parent: MissionRow, connectionId: string) {
  if (!parent.templateId) return null;
  const [template] = await db
    .select()
    .from(whatsappTemplate)
    .where(
      and(
        eq(whatsappTemplate.id, parent.templateId),
        eq(whatsappTemplate.workspaceId, parent.workspaceId),
        eq(whatsappTemplate.connectionId, connectionId),
      ),
    )
    .limit(1);
  if (
    !template ||
    template.status !== "approved" ||
    template.name !== parent.templateName ||
    template.languageCode !== parent.templateLanguage ||
    template.variableCount !== parent.parameters.length
  ) {
    return null;
  }
  return template;
}

async function isOptedOut(row: ContactRow, connectionId: string) {
  const [optOut] = await db
    .select({ id: whatsappOptOut.id })
    .from(whatsappOptOut)
    .where(
      and(
        eq(whatsappOptOut.workspaceId, row.workspaceId),
        eq(whatsappOptOut.connectionId, connectionId),
        eq(whatsappOptOut.contactId, row.contactId),
        eq(whatsappOptOut.optedOut, true),
      ),
    )
    .limit(1);
  return Boolean(optOut);
}

/** The latest customer message and the latest message of any kind. */
async function threadActivity(workspaceId: string, threadKey: string) {
  const [activity] = await db
    .select({
      lastInboundAt:
        sql<Date | null>`max(${message.createdAt}) filter (where ${message.senderType} = 'visitor')`.mapWith(
          message.createdAt,
        ),
      lastMessageAt: max(message.createdAt),
    })
    .from(message)
    .innerJoin(conversation, eq(conversation.id, message.conversationId))
    .where(
      and(
        eq(conversation.workspaceId, workspaceId),
        eq(conversation.visitorId, threadKey),
        eq(conversation.channel, "whatsapp"),
        inArray(message.senderType, ["visitor", "agent", "human"]),
      ),
    );
  return {
    lastInboundAt: activity?.lastInboundAt ?? null,
    lastMessageAt: activity?.lastMessageAt ?? null,
  };
}

// Meta's timestamp of an inbound message (see `inboundAt`), else receipt.
const providerTime = sql`coalesce(
  case when ${message.metadata} ->> 'providerSentAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]+)?Z$'
    then (${message.metadata} ->> 'providerSentAt')::timestamptz at time zone 'UTC' end,
  ${message.createdAt})`;

/** The customer's latest message in the thread, by Meta's timestamp. */
async function latestInbound(workspaceId: string, threadKey: string) {
  const [latest] = await db
    .select({
      id: message.id,
      content: message.content,
      metadata: message.metadata,
      createdAt: message.createdAt,
    })
    .from(message)
    .innerJoin(conversation, eq(conversation.id, message.conversationId))
    .where(
      and(
        eq(conversation.workspaceId, workspaceId),
        eq(conversation.visitorId, threadKey),
        eq(conversation.channel, "whatsapp"),
        eq(message.senderType, "visitor"),
      ),
    )
    .orderBy(
      sql`${providerTime} desc`,
      sql`${message.createdAt} desc`,
      sql`${message.id} desc`,
    )
    .limit(1);
  return latest ?? null;
}

async function loadTranscript(
  workspaceId: string,
  threadKey: string,
): Promise<TranscriptLine[]> {
  const rows = await db
    .select({ senderType: message.senderType, content: message.content })
    .from(message)
    .innerJoin(conversation, eq(conversation.id, message.conversationId))
    .where(
      and(
        eq(conversation.workspaceId, workspaceId),
        eq(conversation.visitorId, threadKey),
        eq(conversation.channel, "whatsapp"),
        inArray(message.senderType, ["visitor", "agent", "human"]),
      ),
    )
    .orderBy(sql`${message.createdAt} desc`, sql`${message.id} desc`)
    .limit(TRANSCRIPT_MESSAGES);
  return rows
    .reverse()
    .flatMap((line): TranscriptLine[] =>
      line.senderType === "visitor" ||
      line.senderType === "agent" ||
      line.senderType === "human"
        ? [{ role: line.senderType, content: line.content }]
        : [],
    );
}

async function meter(
  parent: MissionRow,
  agentId: string | null,
  ctx: PassContext,
  status: "completed" | "aborted" | "errored",
  usage: MissionAiUsage,
) {
  if (usage.promptTokens <= 0 && usage.completionTokens <= 0) return;
  try {
    await db.insert(aiCostEvent).values({
      workspaceId: parent.workspaceId,
      agentId,
      model: ctx.modelName,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      estimatedCostUsd: calculateModelCostUsd(
        ctx.modelName,
        usage.promptTokens,
        usage.completionTokens,
      ).toFixed(6),
      status,
    });
  } catch (error) {
    logger.error(
      { errorName: error instanceof Error ? error.name : "Error" },
      "Recording mission model usage failed",
    );
  }
}

async function agentOf(parent: MissionRow) {
  const [conn] = await db
    .select({ agentId: channelConnection.agentId })
    .from(channelConnection)
    .where(
      and(
        eq(channelConnection.id, parent.connectionId),
        eq(channelConnection.workspaceId, parent.workspaceId),
      ),
    )
    .limit(1);
  return conn?.agentId ?? null;
}

/**
 * The model's verdict on the latest reply, with that reply pinned before
 * the call: a message arriving during it is judged on a later pass.
 */
async function judgeReply(
  row: ContactRow,
  parent: MissionRow,
  threadKey: string,
  ctx: PassContext,
): Promise<{
  verdict: MissionJudgment | "deferred" | "failed";
  reply: Awaited<ReturnType<typeof latestInbound>>;
}> {
  const spend = await checkWorkspaceSpendCap(row.workspaceId, ctx.now);
  if (!spend.allowed) return { verdict: "deferred", reply: null };
  const reply = await latestInbound(row.workspaceId, threadKey);
  const transcript = await loadTranscript(row.workspaceId, threadKey);
  const result = await judgeMissionGoal({
    model: ctx.model(),
    goal: parent.goal,
    transcript,
  });
  await meter(
    parent,
    await agentOf(parent),
    ctx,
    result.ok ? "completed" : result.status,
    result.usage,
  );
  return { verdict: result.ok ? result.judgment : "failed", reply };
}

/** A model-written follow-up; no text when the call fails (template then). */
async function draftReply(
  row: ContactRow,
  parent: MissionRow,
  threadKey: string,
  ctx: PassContext,
): Promise<{ deferred: boolean; text: string | null }> {
  const spend = await checkWorkspaceSpendCap(row.workspaceId, ctx.now);
  if (!spend.allowed) return { deferred: true, text: null };
  const result = await draftMissionFollowUp({
    model: ctx.model(),
    goal: parent.goal,
    transcript: await loadTranscript(row.workspaceId, threadKey),
    attempt: row.attempts + 1,
    maxAttempts: parent.maxAttempts,
  });
  await meter(
    parent,
    await agentOf(parent),
    ctx,
    result.ok ? "completed" : result.status,
    result.usage,
  );
  return { deferred: false, text: result.ok ? result.text : null };
}

/**
 * Stores the message in the contact's thread, queues it in the outbox's
 * bulk lane and advances the contact, in one transaction guarded by the
 * attempt counter read at claim time.
 */
async function sendFollowUp(
  row: ContactRow,
  parent: MissionRow,
  conn: LiveConnection,
  template: typeof whatsappTemplate.$inferSelect,
  kind: "template" | "text",
  text: string,
  ctx: PassContext,
): Promise<ContactOutcome> {
  // Model calls may have taken a while: quiet hours on the current clock.
  const now = ctx.clock();
  const sendAt = nextSendTime(now, {
    start: parent.quietStart,
    end: parent.quietEnd,
    timeZone: parent.timezone,
  });
  if (sendAt > now) {
    await later(row, sendAt);
    return "waiting";
  }
  const refusal: { code: string | null } = { code: null };
  try {
    return await db.transaction(async (tx) => {
      // The number's throttle and Meta's messaging limit, shared with
      // campaigns and counted exactly under the workspace's send lock.
      await lockWhatsAppSends(tx, parent.workspaceId, { wait: true });
      const allowance = await whatsAppSendAllowance(
        tx,
        {
          workspaceId: parent.workspaceId,
          connectionId: conn.id,
          messagingLimit: conn.messagingLimit,
          now,
        },
        ctx.limits,
      );
      if (allowance.count <= 0) {
        refusal.code = allowance.limitedBy;
        tx.rollback();
      }
      const advanced = await updateClaimed(
        row,
        {
          attempts: row.attempts + 1,
          lastSentAt: now,
          draftKind: null,
          draftText: null,
          draftApproved: false,
          nextActionAt: new Date(
            now.getTime() + parent.followUpAfterHours * HOUR_MS,
          ),
        },
        tx,
      );
      if (!advanced) return "waiting" as const;
      const thread = await findOrCreateWhatsAppThread(tx, conn, row.contactId, {
        newStatus: "closed",
      });
      const [saved] = await tx
        .insert(message)
        .values({
          conversationId: thread.id,
          senderType: "agent",
          content: text,
          deliveryStatus: "pending",
          metadata: {
            ...(kind === "template"
              ? {
                  whatsappTemplate: {
                    templateId: template.id,
                    name: template.name,
                    languageCode: template.languageCode,
                    parameters: parent.parameters,
                  },
                }
              : {}),
            missionId: parent.id,
            missionAttempt: row.attempts + 1,
            // The outbox drops it rather than send it late.
            missionSendBy: new Date(
              now.getTime() + MISSION_SEND_BY_MS,
            ).toISOString(),
          },
          createdAt: sql`clock_timestamp()`,
        })
        .returning({ id: message.id });
      if (!saved) throw new Error("Failed to store the mission message");
      await tx
        .update(conversation)
        .set({ lastMessageAt: sql`clock_timestamp()` })
        .where(
          and(
            eq(conversation.id, thread.id),
            eq(conversation.workspaceId, parent.workspaceId),
          ),
        );
      const queued = await sendWhatsAppMessage(tx, {
        workspaceId: parent.workspaceId,
        messageId: saved.id,
        bulk: true,
      });
      // Refused by the outbox's rules: undo the whole send.
      if (!queued.queued) {
        refusal.code = queued.code;
        tx.rollback();
      }
      await tx
        .update(missionContact)
        .set({ lastMessageId: saved.id, conversationId: thread.id })
        .where(eq(missionContact.id, row.id));
      return "sent" as const;
    });
  } catch (error) {
    if (refusal.code === null) throw error;
    if (refusal.code === "contact_opted_out") {
      return finish(row, now, "opted_out", "contact_opted_out");
    }
    // The number is full for now: try again shortly, nothing changed.
    if (refusal.code === "throttled" || refusal.code === "messaging_limit") {
      await later(row, new Date(now.getTime() + THROTTLE_RETRY_MS));
      return "waiting";
    }
    // Outside the 24h window: the next pass sends the template instead.
    await updateClaimed(row, {
      draftKind: null,
      draftText: null,
      draftApproved: false,
      nextActionAt: now,
    });
    return "waiting";
  }
}
