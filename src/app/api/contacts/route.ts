import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { handleApiError, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import type { ContactDTO } from "@/lib/types";

// Page size + one extra row so `hasMore` can be derived without a count query
// (same take+1 probe the leads GET uses).
const PAGE_SIZE = 100;

/**
 * Contacts (Chatbase parity) — the customer directory: every Contact record
 * created from widget conversations (lead capture / takeover linking), with
 * rolled-up activity counts so the directory answers "who talks to us, how
 * often, through which channel" without N+1 queries.
 */
export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth("SUPPORT_AGENT");
    const sp = req.nextUrl.searchParams;

    // ── Detail mode: ?id=<contactId> → contact + linked conversations/leads ──
    const detailId = sp.get("id");
    if (detailId) {
      const contact = await db.contact.findFirst({
        where: { id: detailId, orgId: ctx.orgId },
        include: {
          conversations: {
            orderBy: { lastMessageAt: "desc" },
            take: 20,
            select: { id: true, title: true, status: true, channel: true, lastMessageAt: true, agent: { select: { name: true } } },
          },
          leads: { orderBy: { createdAt: "desc" }, take: 20, select: { id: true, name: true, status: true, interest: true, createdAt: true } },
          _count: { select: { conversations: true, leads: true, appointments: true } },
        },
      });
      if (!contact) return jsonOk({ contact: null });
      return jsonOk({
        contact: {
          id: contact.id,
          orgId: contact.orgId,
          name: contact.name,
          phone: contact.phone,
          email: contact.email,
          visitorId: contact.visitorId,
          channel: contact.channel,
          conversationCount: contact._count.conversations,
          leadCount: contact._count.leads,
          appointmentCount: contact._count.appointments,
          lastConversationAt: contact.conversations[0]?.lastMessageAt?.toISOString() ?? null,
          createdAt: contact.createdAt.toISOString(),
          updatedAt: contact.updatedAt.toISOString(),
          conversations: contact.conversations.map((c) => ({
            id: c.id,
            title: c.title,
            status: c.status,
            channel: c.channel,
            agentName: c.agent.name,
            lastMessageAt: c.lastMessageAt.toISOString(),
          })),
          leads: contact.leads.map((l) => ({
            id: l.id,
            name: l.name,
            status: l.status,
            interest: l.interest,
            createdAt: l.createdAt.toISOString(),
          })),
        },
      });
    }

    // Length-capped search across the contact's visible fields (bounded like
    // the conversations GET — unvalidated params never reach the where-clause).
    const q = (sp.get("q") ?? "").trim().slice(0, 100);
    const offsetRaw = Number(sp.get("offset") ?? "0");
    const offset = Number.isInteger(offsetRaw) && offsetRaw > 0 && offsetRaw <= 100000 ? offsetRaw : 0;

    const rows = await db.contact.findMany({
      where: {
        orgId: ctx.orgId,
        ...(q
          ? {
              OR: [
                { name: { contains: q } },
                { phone: { contains: q } },
                { email: { contains: q } },
              ],
            }
          : {}),
      },
      include: {
        _count: { select: { conversations: true, leads: true, appointments: true } },
        conversations: { orderBy: { lastMessageAt: "desc" }, take: 1, select: { lastMessageAt: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: PAGE_SIZE + 1,
      ...(offset ? { skip: offset } : {}),
    });

    const hasMore = rows.length > PAGE_SIZE;
    const page = rows.slice(0, PAGE_SIZE);
    const contacts: ContactDTO[] = page.map((c) => ({
      id: c.id,
      orgId: c.orgId,
      name: c.name,
      phone: c.phone,
      email: c.email,
      visitorId: c.visitorId,
      channel: c.channel,
      conversationCount: c._count.conversations,
      leadCount: c._count.leads,
      appointmentCount: c._count.appointments,
      lastConversationAt: c.conversations[0]?.lastMessageAt?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));

    return jsonOk({ contacts, hasMore });
  } catch (e) {
    return handleApiError(e);
  }
}
