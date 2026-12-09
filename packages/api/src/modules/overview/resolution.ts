/**
 * Conversation outcomes and the strict AI resolution rate (issue #607), for
 * the conversations that started in an Analytics period (whole UTC days, as
 * the rest of the overview), optionally one agent's and one channel's.
 *
 * A conversation counts as resolved by the AI only when all of these hold:
 *
 * - the analysis outcome is `resolved` (not a lead, a booking, a handoff,
 *   unresolved or still going on);
 * - no person took part: no handoff and no staff reply, even one after the
 *   analysis ran;
 * - the customer was not unhappy: the analysed sentiment is not negative
 *   and the conversation was not rated thumbs down;
 * - the customer did not come back with the same issue: no later
 *   conversation of the same contact (else the same visitor) within
 *   `CAME_BACK_DAYS` of this one's last message has the same analysed topic
 *   or intent.
 *
 * The rate is over the analysed conversations that finished (every outcome
 * but `ongoing`). Playground conversations never count; every query is
 * scoped by the workspace id from the route.
 */
import { and, eq, gte, isNotNull, lt, ne, sql } from "@workspace/db";
import {
  CONVERSATION_OUTCOMES,
  conversation,
  conversationAnalysis,
  conversationChannelEnum,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { humanTookPartSql } from "../analysis/signals";
import { listWorkspaceAgents, periodWindow } from "./service";

import type { OverviewPeriod } from "./service";
import type { SQL } from "@workspace/db";
import type { ConversationOutcome } from "@workspace/db/schema";

/** A later conversation on the same issue this soon means it came back. */
export const CAME_BACK_DAYS = 7;

/** The channels the report can be filtered by (never the playground). */
export const RESOLUTION_CHANNELS = conversationChannelEnum.enumValues.filter(
  (channel) => channel !== "playground",
);

export type ResolutionChannel = (typeof RESOLUTION_CHANNELS)[number];

type Channel = (typeof conversationChannelEnum.enumValues)[number];

interface Counts {
  analyzed: number;
  finished: number;
  aiResolved: number;
}

/** A later conversation of the same customer about the same issue. */
function cameBackSql() {
  return sql`exists (
    select 1 from ${conversation} as later
    join ${conversationAnalysis} as later_analysis
      on later_analysis.conversation_id = later.id
      and later_analysis.workspace_id = later.workspace_id
    where later.workspace_id = ${conversation.workspaceId}
      and later.id <> ${conversation.id}
      and later.channel <> 'playground'
      and later.created_at > ${conversation.createdAt}
      and later.created_at <= ${conversation.lastMessageAt} + make_interval(days => ${CAME_BACK_DAYS})
      and (later.contact_id = ${conversation.contactId}
        or (${conversation.contactId} is null
          and later.visitor_id = ${conversation.visitorId}))
      and ((coalesce(${conversationAnalysis.topic}, '') <> ''
          and later_analysis.topic = ${conversationAnalysis.topic})
        or (coalesce(${conversationAnalysis.intent}, '') <> ''
          and later_analysis.intent = ${conversationAnalysis.intent})))`;
}

/** Adds a row's counts to its group's. */
function addCounts<K>(map: Map<K, Counts>, key: K, counts: Counts) {
  const current = map.get(key) ?? { analyzed: 0, finished: 0, aiResolved: 0 };
  current.analyzed += counts.analyzed;
  current.finished += counts.finished;
  current.aiResolved += counts.aiResolved;
  map.set(key, current);
}

const countWhere = (condition: SQL) =>
  sql<number>`(count(*) filter (where ${condition}))::int`;

const rate = (counts: Counts) =>
  counts.finished > 0 ? counts.aiResolved / counts.finished : null;

export async function getResolutionReport(
  workspaceId: string,
  days: OverviewPeriod,
  filter: { agentId?: string; channel?: ResolutionChannel } = {},
  now: Date = new Date(),
) {
  const { from, until } = periodWindow(days, now);
  const isResolved = sql`${conversationAnalysis.outcome} = 'resolved'`;
  const humanTookPart = humanTookPartSql(conversation.id);
  // `is true`: an unrated conversation (null) is not unhappy.
  const unhappy = sql`(${conversationAnalysis.sentiment} = 'negative'
    or ${conversation.csatRating} = 'down') is true`;
  const cameBack = cameBackSql();

  const [rows, agents] = await Promise.all([
    db
      .select({
        agentId: conversation.agentId,
        channel: conversation.channel,
        outcome: conversationAnalysis.outcome,
        conversations: sql<number>`count(*)::int`,
        // Resolved, but not by the AI alone, each counted under its first
        // reason in this order.
        humanTookPart: countWhere(sql`${isResolved} and ${humanTookPart}`),
        unhappy: countWhere(
          sql`${isResolved} and not ${humanTookPart} and ${unhappy}`,
        ),
        cameBack: countWhere(
          sql`${isResolved} and not ${humanTookPart} and not ${unhappy} and ${cameBack}`,
        ),
      })
      .from(conversationAnalysis)
      .innerJoin(
        conversation,
        and(
          eq(conversation.id, conversationAnalysis.conversationId),
          eq(conversation.workspaceId, conversationAnalysis.workspaceId),
        ),
      )
      .where(
        and(
          eq(conversation.workspaceId, workspaceId),
          filter.agentId ? eq(conversation.agentId, filter.agentId) : undefined,
          filter.channel
            ? eq(conversation.channel, filter.channel)
            : ne(conversation.channel, "playground"),
          gte(conversation.createdAt, from),
          lt(conversation.createdAt, until),
          isNotNull(conversationAnalysis.outcome),
        ),
      )
      .groupBy(
        conversation.agentId,
        conversation.channel,
        conversationAnalysis.outcome,
      ),
    listWorkspaceAgents(workspaceId),
  ]);

  const outcomes = Object.fromEntries(
    CONVERSATION_OUTCOMES.map((outcome) => [outcome, 0]),
  ) as Record<ConversationOutcome, number>;
  const excluded = { humanTookPart: 0, unhappy: 0, cameBack: 0 };
  const totals: Counts = { analyzed: 0, finished: 0, aiResolved: 0 };
  const byChannel = new Map<Channel, Counts>();
  const byAgent = new Map<string, Counts>();
  for (const row of rows) {
    if (!row.outcome) continue;
    const notByAi = row.humanTookPart + row.unhappy + row.cameBack;
    const counts: Counts = {
      analyzed: row.conversations,
      finished: row.outcome === "ongoing" ? 0 : row.conversations,
      aiResolved: row.outcome === "resolved" ? row.conversations - notByAi : 0,
    };
    outcomes[row.outcome] += row.conversations;
    excluded.humanTookPart += row.humanTookPart;
    excluded.unhappy += row.unhappy;
    excluded.cameBack += row.cameBack;
    addCounts(byChannel, row.channel, counts);
    addCounts(byAgent, row.agentId, counts);
    totals.analyzed += counts.analyzed;
    totals.finished += counts.finished;
    totals.aiResolved += counts.aiResolved;
  }

  const agentNames = new Map(agents.map((row) => [row.id, row.name]));
  return {
    period: { days, from, until, timeZone: "UTC" as const },
    filter: {
      agentId: filter.agentId ?? null,
      channel: filter.channel ?? null,
    },
    agents,
    totals: { ...totals, rate: rate(totals), outcomes, excluded },
    // Most finished conversations first.
    byChannel: [...byChannel]
      .map(([channel, counts]) => ({ channel, ...counts, rate: rate(counts) }))
      .sort(
        (a, b) => b.finished - a.finished || a.channel.localeCompare(b.channel),
      ),
    byAgent: [...byAgent]
      .map(([agentId, counts]) => ({
        agentId,
        name: agentNames.get(agentId) ?? "",
        ...counts,
        rate: rate(counts),
      }))
      .sort((a, b) => b.finished - a.finished || a.name.localeCompare(b.name)),
  };
}

export type ResolutionReport = Awaited<ReturnType<typeof getResolutionReport>>;
