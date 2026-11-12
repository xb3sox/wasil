import { describe, expect, it } from "vitest";
import { POST as replyPOST } from "@/app/api/conversations/[id]/messages/route";
import { db } from "@/lib/db";
import {
  authHeaders,
  buildRequest,
  callRoute,
  seedAgent,
  seedConversation,
  seedMembership,
  seedOrg,
  seedSessionFor,
  seedUser,
  uniqueIp,
  uniq,
} from "./helpers";

/**
 * Audit r5 (R5A-2): the staff-reply flip used to be unconditional, so posting
 * a reply to a RESOLVED thread silently resurrected it — the exact outcome
 * takeover refuses ("RESOLVED is the only terminal state the API refuses to
 * resurrect", FN-7). Pins both sides of the new conditional flip:
 *  - RESOLVED thread → 409, no message row (the tx rolls back atomically).
 *  - AI-handled thread → 201 + HUMAN_HANDLING flip (the normal reply contract).
 */

async function actor() {
  const org = await seedOrg({ plan: "BUSINESS" });
  const user = await seedUser();
  await seedMembership(user.id, org.id, "SUPPORT_AGENT");
  const token = await seedSessionFor(user.id);
  return { org, token };
}

describe("POST /api/conversations/[id]/messages — terminal-state guard (audit r5)", () => {
  it("409s a staff reply to a RESOLVED thread and persists nothing", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));
    await db.conversation.update({ where: { id: conv.id }, data: { status: "RESOLVED" } });

    const req = buildRequest(`/api/conversations/${conv.id}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: "شكراً لتواصلك" }),
    });
    const res = await callRoute(replyPOST, req, {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
      params: { id: conv.id },
    });
    expect(res.status).toBe(409);

    // The transaction rolled back atomically: no AGENT row, status untouched.
    const msgs = await db.message.findMany({ where: { conversationId: conv.id, senderType: "AGENT" } });
    expect(msgs).toHaveLength(0);
    const fresh = await db.conversation.findUnique({ where: { id: conv.id } });
    expect(fresh?.status).toBe("RESOLVED");
    expect(fresh?.handlingMode).toBe("AI");
  });

  it("replies normally to an AI-handled thread: 201 + HUMAN_HANDLING flip (guard does not over-block)", async () => {
    const { org, token } = await actor();
    const agent = await seedAgent(org.id);
    const conv = await seedConversation(org.id, agent.id, uniq("hash"), uniq("visitor"));

    const req = buildRequest(`/api/conversations/${conv.id}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: "أهلاً بك، كيف أساعدك؟" }),
    });
    const res = await callRoute(replyPOST, req, {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
      params: { id: conv.id },
    });
    expect(res.status).toBe(201);

    const fresh = await db.conversation.findUnique({ where: { id: conv.id } });
    expect(fresh?.status).toBe("HUMAN_HANDLING");
    expect(fresh?.handlingMode).toBe("HUMAN");
    expect(
      await db.message.count({ where: { conversationId: conv.id, senderType: "AGENT" } }),
    ).toBe(1);
  });
});
