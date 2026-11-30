/**
 * Workspace Home overview (issue #89): setup progress and a few real numbers
 * for a period, each from an existing table, every query scoped by the
 * workspace id from the route. Nothing is cached.
 *
 * Periods are whole UTC days (today plus the N-1 days before it). There is no
 * workspace time zone in the schema yet, and the AI reply quota the API
 * enforces also counts by UTC calendar month, so UTC keeps the numbers
 * consistent with each other.
 */
import { and, desc, eq, gte, inArray, ne, sql } from "@workspace/db";
import {
  agent,
  appointmentRequest,
  auditEvent,
  contact,
  conversation,
  dataSource,
  lead,
  message,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { checkWorkspaceChatQuota } from "../billing/entitlements";

export const OVERVIEW_PERIODS = [7, 30] as const;
export type OverviewPeriod = (typeof OVERVIEW_PERIODS)[number];

/** Handoff transitions that put a human on the conversation. */
const HANDOFF_ACTIONS = [
  "conversation.escalate",
  "conversation.external_escalate",
  "conversation.takeover",
];

const ATTENTION_LIMIT = 5;

const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` (UTC) of a date. */
export const utcDay = (date: Date) => date.toISOString().slice(0, 10);

/** The period's first instant (UTC midnight) and its day keys, oldest first. */
export function periodWindow(days: number, now: Date = new Date()) {
  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const from = new Date(today - (days - 1) * DAY_MS);
  const keys = Array.from({ length: days }, (_, i) =>
    utcDay(new Date(from.getTime() + i * DAY_MS)),
  );
  return { from, keys };
}

/**
 * When a widget conversation last started (the only honest "the widget is on
 * a site" signal: the widget does not record the embedding origin).
 */
export async function getLastWidgetConversationAt(
  workspaceId: string,
  agentId?: string,
): Promise<Date | null> {
  const [latest] = await db
    .select({ createdAt: conversation.createdAt })
    .from(conversation)
    .where(
      and(
        eq(conversation.workspaceId, workspaceId),
        agentId ? eq(conversation.agentId, agentId) : undefined,
        eq(conversation.channel, "widget"),
      ),
    )
    .orderBy(desc(conversation.createdAt))
    .limit(1);
  return latest?.createdAt ?? null;
}

async function getSetup(workspaceId: string) {
  const [agents, [knowledge], [preview], lastWidgetAt] = await Promise.all([
    db
      .select({
        id: agent.id,
        name: agent.name,
        published: sql<boolean>`${agent.currentReleaseId} is not null`,
      })
      .from(agent)
      .where(eq(agent.workspaceId, workspaceId))
      .orderBy(agent.createdAt, agent.id),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(dataSource)
      .where(eq(dataSource.workspaceId, workspaceId)),
    db
      .select({ id: conversation.id })
      .from(conversation)
      .where(
        and(
          eq(conversation.workspaceId, workspaceId),
          eq(conversation.channel, "playground"),
        ),
      )
      .limit(1),
    getLastWidgetConversationAt(workspaceId),
  ]);
  // The agent the setup steps point at: the first published one, else the
  // first created.
  const focus = agents.find((a) => a.published) ?? agents[0] ?? null;
  return {
    agentCount: agents.length,
    agent: focus ? { id: focus.id, name: focus.name } : null,
    knowledgeSources: knowledge?.count ?? 0,
    previewed: Boolean(preview),
    published: agents.some((a) => a.published),
    widgetSeenAt: lastWidgetAt,
  };
}

async function getActivity(workspaceId: string, from: Date, keys: string[]) {
  const customerConversations = and(
    eq(conversation.workspaceId, workspaceId),
    ne(conversation.channel, "playground"),
    gte(conversation.createdAt, from),
  );
  const handedOff = sql<boolean>`exists (select 1 from ${auditEvent}
    where ${auditEvent.workspaceId} = ${workspaceId}
      and ${auditEvent.resourceType} = 'conversation'
      and ${auditEvent.resourceId} = ${conversation.id}
      and ${inArray(auditEvent.action, HANDOFF_ACTIONS)})`;

  const [daily, [leads], [appointments], [replies]] = await Promise.all([
    db
      .select({
        day: sql<string>`to_char(date_trunc('day', ${conversation.createdAt}), 'YYYY-MM-DD')`,
        conversations: sql<number>`count(*)::int`,
        handedOff: sql<number>`(count(*) filter (where ${handedOff}))::int`,
      })
      .from(conversation)
      .where(customerConversations)
      .groupBy(sql`1`),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(lead)
      .where(and(eq(lead.workspaceId, workspaceId), gte(lead.createdAt, from))),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(appointmentRequest)
      .where(
        and(
          eq(appointmentRequest.workspaceId, workspaceId),
          gte(appointmentRequest.createdAt, from),
        ),
      ),
    db
      .select({
        total: sql<number>`count(*)::int`,
        refused: sql<number>`(count(*) filter (where ${message.isRefusal}))::int`,
      })
      .from(message)
      .innerJoin(conversation, eq(conversation.id, message.conversationId))
      .where(
        and(
          eq(conversation.workspaceId, workspaceId),
          ne(conversation.channel, "playground"),
          eq(message.senderType, "agent"),
          gte(message.createdAt, from),
        ),
      ),
  ]);

  const byDay = new Map(daily.map((row) => [row.day, row]));
  const series = keys.map((date) => ({
    date,
    conversations: byDay.get(date)?.conversations ?? 0,
  }));
  const conversations = daily.reduce((sum, row) => sum + row.conversations, 0);
  return {
    series,
    totals: {
      conversations,
      handedOff: daily.reduce((sum, row) => sum + row.handedOff, 0),
      leads: leads?.count ?? 0,
      appointments: appointments?.count ?? 0,
      aiReplies: replies?.total ?? 0,
      unanswered: replies?.refused ?? 0,
    },
  };
}

async function getAttention(workspaceId: string) {
  const failedWhatsApp = and(
    eq(conversation.workspaceId, workspaceId),
    eq(conversation.channel, "whatsapp"),
    eq(message.deliveryStatus, "failed"),
  );
  const [
    waiting,
    [waitingCount],
    failedSends,
    [failedSendCount],
    failedSources,
    [failedSourceCount],
  ] = await Promise.all([
    db
      .select({
        id: conversation.id,
        title: conversation.title,
        contactName: contact.name,
        lastMessageAt: conversation.lastMessageAt,
      })
      .from(conversation)
      .leftJoin(
        contact,
        and(
          eq(contact.id, conversation.contactId),
          eq(contact.workspaceId, workspaceId),
        ),
      )
      .where(
        and(
          eq(conversation.workspaceId, workspaceId),
          eq(conversation.status, "waiting"),
        ),
      )
      .orderBy(desc(conversation.lastMessageAt), desc(conversation.id))
      .limit(ATTENTION_LIMIT),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(conversation)
      .where(
        and(
          eq(conversation.workspaceId, workspaceId),
          eq(conversation.status, "waiting"),
        ),
      ),
    db
      .select({
        conversationId: message.conversationId,
        contactName: contact.name,
        createdAt: message.createdAt,
      })
      .from(message)
      .innerJoin(conversation, eq(conversation.id, message.conversationId))
      .leftJoin(
        contact,
        and(
          eq(contact.id, conversation.contactId),
          eq(contact.workspaceId, workspaceId),
        ),
      )
      .where(failedWhatsApp)
      .orderBy(desc(message.createdAt), desc(message.id))
      .limit(ATTENTION_LIMIT),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(message)
      .innerJoin(conversation, eq(conversation.id, message.conversationId))
      .where(failedWhatsApp),
    db
      .select({
        id: dataSource.id,
        name: dataSource.name,
        agentId: dataSource.agentId,
        agentName: agent.name,
      })
      .from(dataSource)
      .innerJoin(
        agent,
        and(
          eq(agent.id, dataSource.agentId),
          eq(agent.workspaceId, workspaceId),
        ),
      )
      .where(
        and(
          eq(dataSource.workspaceId, workspaceId),
          eq(dataSource.status, "failed"),
        ),
      )
      .orderBy(desc(dataSource.updatedAt), desc(dataSource.id))
      .limit(ATTENTION_LIMIT),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(dataSource)
      .where(
        and(
          eq(dataSource.workspaceId, workspaceId),
          eq(dataSource.status, "failed"),
        ),
      ),
  ]);
  return {
    waiting: { count: waitingCount?.count ?? 0, items: waiting },
    failedWhatsApp: { count: failedSendCount?.count ?? 0, items: failedSends },
    failedSources: {
      count: failedSourceCount?.count ?? 0,
      items: failedSources,
    },
  };
}

export async function getWorkspaceOverview(
  workspaceId: string,
  days: OverviewPeriod,
  now: Date = new Date(),
) {
  const { from, keys } = periodWindow(days, now);
  const [setup, activity, attention, quota] = await Promise.all([
    getSetup(workspaceId),
    getActivity(workspaceId, from, keys),
    getAttention(workspaceId),
    checkWorkspaceChatQuota(workspaceId),
  ]);
  return {
    period: { days, from, to: now, timeZone: "UTC" as const },
    setup,
    ...activity,
    // What the API enforces: AI replies this UTC calendar month.
    aiReplyQuota: { used: quota.used, limit: quota.limit },
    attention,
  };
}

export type WorkspaceOverview = Awaited<
  ReturnType<typeof getWorkspaceOverview>
>;
