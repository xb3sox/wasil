import { sql } from "@workspace/db";
import { db } from "@workspace/db/server";

import { env } from "../../env";
import { CHALLENGE_DIALECTS } from "../../schema";

import type { ChallengeDialect, ChallengeScoreboard } from "../../schema";

/** Consented replies shown on the public page. */
const EXAMPLE_LIMIT = 6;
const REDACTED = "•••";

/**
 * Emails, links and phone numbers (7+ digits, Arabic-Indic too, with
 * spaces, dashes or a leading +) are hidden even in a consented message:
 * the public page never shows a way to reach the asker.
 */
const CONTACT_PATTERNS = [
  /[^\s@]+@[^\s@]+\.[^\s@]+/g,
  /\bhttps?:\/\/\S+|\bwww\.\S+/gi,
  /\+?[\d٠-٩](?:[\s-]?[\d٠-٩]){6,}/g,
];

export function redactContactDetails(text: string): string {
  return CONTACT_PATTERNS.reduce(
    (current, pattern) => current.replace(pattern, REDACTED),
    text,
  );
}

/** The visitor message the reply `m` answers: the last one before it. */
const questionJoinSql = sql`
  left join lateral (
    select q.content
    from message q
    where q.conversation_id = m.conversation_id
      and q.sender_type = 'visitor'
      and (q.created_at, q.id) < (m.created_at, m.id)
    order by q.created_at desc, q.id desc
    limit 1
  ) q on true
`;

/**
 * The challenge agent's replies to customers: AI replies (not staff), in
 * its conversations outside the playground, so the team's own tests never
 * count. `m` is the reply, `c` its conversation, `r` the owner's review and,
 * with `withQuestion`, `q.content` the question it answers.
 */
export const challengeRepliesSql = (
  agentId: string,
  { withQuestion = false } = {},
) => sql`
  from message m
  join conversation c on c.id = m.conversation_id
  left join challenge_review r on r.message_id = m.id
  ${withQuestion ? questionJoinSql : sql``}
  where c.agent_id = ${agentId}
    and c.channel <> 'playground'
    and m.sender_type = 'agent'
`;

export interface ScoreboardOptions {
  /** Defaults to DIALECT_CHALLENGE_AGENT_ID; null reads as not configured. */
  agentId?: string | null;
}

/**
 * Public dialect challenge scoreboard (issue #583): answered, refused and
 * wrong replies per hand-tagged dialect. Untagged replies count as `other`;
 * a reply marked wrong counts as wrong, not answered. Only replies with the
 * asker's consent are shown, contact details hidden, with no visitor,
 * conversation or workspace identifiers.
 */
export async function getChallengeScoreboard(
  options: ScoreboardOptions = {},
): Promise<ChallengeScoreboard> {
  const agentId =
    options.agentId === undefined
      ? (env.DIALECT_CHALLENGE_AGENT_ID ?? null)
      : options.agentId;
  const generatedAt = new Date().toISOString();
  const zero = { answered: 0, refused: 0, wrong: 0 };
  if (!agentId) {
    return {
      configured: false,
      generatedAt,
      total: zero,
      dialects: CHALLENGE_DIALECTS.map((dialect) => ({ dialect, ...zero })),
      examples: [],
    };
  }

  const [counts, examples] = await Promise.all([
    db.execute<{
      dialect: ChallengeDialect;
      answered: number;
      refused: number;
      wrong: number;
    }>(sql`
      select coalesce(r.dialect, 'other') as "dialect",
        (count(*) filter (
          where not m.is_refusal and not coalesce(r.is_wrong, false)))::int
          as "answered",
        (count(*) filter (where m.is_refusal))::int as "refused",
        (count(*) filter (
          where not m.is_refusal and coalesce(r.is_wrong, false)))::int
          as "wrong"
      ${challengeRepliesSql(agentId)}
      group by 1
    `),
    db.execute<{
      id: string;
      dialect: ChallengeDialect;
      isRefusal: boolean;
      isWrong: boolean;
      question: string | null;
      reply: string;
    }>(sql`
      select m.id as "id", r.dialect as "dialect",
        m.is_refusal as "isRefusal", r.is_wrong as "isWrong",
        q.content as "question", m.content as "reply"
      ${challengeRepliesSql(agentId, { withQuestion: true })}
        and r.has_consent
      order by m.created_at desc, m.id desc
      limit ${EXAMPLE_LIMIT}
    `),
  ]);

  const byDialect = new Map(counts.map((row) => [row.dialect, row]));
  const dialects = CHALLENGE_DIALECTS.map((dialect) => {
    const row = byDialect.get(dialect);
    return {
      dialect,
      answered: row?.answered ?? 0,
      refused: row?.refused ?? 0,
      wrong: row?.wrong ?? 0,
    };
  });
  const total = dialects.reduce(
    (sum, row) => ({
      answered: sum.answered + row.answered,
      refused: sum.refused + row.refused,
      wrong: sum.wrong + row.wrong,
    }),
    zero,
  );

  return {
    configured: true,
    generatedAt,
    total,
    dialects,
    examples: examples.map((row) => ({
      id: row.id,
      dialect: row.dialect,
      outcome: row.isRefusal ? "refused" : row.isWrong ? "wrong" : "answered",
      question:
        row.question === null ? null : redactContactDetails(row.question),
      reply: redactContactDetails(row.reply),
    })),
  };
}
