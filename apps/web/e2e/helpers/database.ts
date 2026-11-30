import postgres from "postgres";

/**
 * Direct database writes for states no public API can reach in E2E (there is
 * no model provider, so a visitor cannot be escalated through the widget).
 * Uses the same DATABASE_URL the setup migrates; rows go away with the
 * workspace (ON DELETE CASCADE).
 */
export const seedWaitingConversations = async ({
  workspaceId,
  agentId,
  count,
}: {
  workspaceId: string;
  agentId: string;
  count: number;
}) => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required to seed E2E data");
  const sql = postgres(url, { max: 1 });
  try {
    await sql`
      insert into conversation (id, workspace_id, agent_id, visitor_id, status,
        channel, handling_mode, unread_count, updated_at)
      select 'e2e-' || md5(random()::text || g), ${workspaceId}, ${agentId},
        'e2e-visitor-' || g, 'waiting', 'widget', 'human', 1, now()
      from generate_series(1, ${count}::int) g`;
  } finally {
    await sql.end();
  }
};
