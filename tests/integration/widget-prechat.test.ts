import { beforeEach, describe, expect, it } from "vitest";
import { GET as widgetConfigGET } from "@/app/api/widget/[publicId]/config/route";
import { POST as widgetSessionPOST } from "@/app/api/widget/[publicId]/session/route";
import { agentWidgetConfigSchema } from "@/lib/server/agent-utils";
import { db } from "@/lib/db";
import {
  buildRequest,
  callRoute,
  jsonOf,
  seedAgent,
  seedOrg,
  uniq,
  uniqueIp,
} from "./helpers";

/**
 * ISSUE-127 C3 integration suite — the widget pre-chat form (the conversion-
 * quality upgrade on top of the PII-free-by-default posture).
 *
 * Pins:
 *  - config route: preChat flags surface to the embed (enabled agent), the
 *    absent config degrades to disabled, and a legacy/corrupt
 *    enabled-with-no-fields row ALSO degrades to disabled (read-time defense
 *    mirroring the write-path zod refine).
 *  - session route gating: disabled agent → the handshake needs NO form data
 *    and DROPS any supplied PII (no contact rows — the agent never opted in);
 *    enabled agent → a session with PII find-or-creates the org Contact
 *    (phone match first, WhatsApp-ingest style) and links conversation.contactId.
 *  - validation: phone must be E.164-ish (8–15 digits, optional +, separators
 *    collapse, leading + normalized) → 400 VALIDATION otherwise; name is
 *    1..80 post-bidi-strip.
 *  - bidi: Trojan-Source override controls are stripped from the stored name.
 *  - org isolation: contact matching is scoped to the agent's org — the same
 *    phone in two orgs is two contacts, never a cross-tenant link.
 */

const PRECHAT_ON = JSON.stringify({
  preChat: { enabled: true, askName: true, askPhone: true },
});

interface SessionResponse {
  conversationId: string;
  sessionToken: string;
  status: string;
}

/** POST /api/widget/[publicId]/session with a unique IP (burst-limiter isolation). */
function sessionCall(
  publicId: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return callRoute(
    widgetSessionPOST,
    buildRequest(`/api/widget/${publicId}/session`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": uniqueIp() },
      body: JSON.stringify(body),
    }),
    { params: { publicId } },
  );
}

function configCall(publicId: string): Promise<Response> {
  return callRoute(
    widgetConfigGET,
    buildRequest(`/api/widget/${publicId}/config`, {
      headers: { "x-real-ip": uniqueIp() },
    }),
    { params: { publicId } },
  );
}

beforeEach(async () => {
  // Session creations write analyticsEvent rows via noteLiveConversationCreated —
  // count-based assertions below read contacts/conversations only, but keep the
  // baseline explicit so a stray failure cannot hide in shared state.
  await db.contact.deleteMany({});
});

describe("widget config route — preChat exposure", () => {
  it("an enabled agent surfaces the exact flags to the embed", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, {});
    await db.agent.update({ where: { id: agent.id }, data: { widgetConfig: PRECHAT_ON } });

    const res = await configCall(agent.publicId);
    expect(res.status).toBe(200);
    const body = await jsonOf<{ preChat?: { enabled: boolean; askName: boolean; askPhone: boolean } }>(res);
    expect(body.preChat).toEqual({ enabled: true, askName: true, askPhone: true });
  });

  it("an agent without preChat config degrades to disabled (PII-free default)", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, {});

    const res = await configCall(agent.publicId);
    expect(res.status).toBe(200);
    const body = await jsonOf<{ preChat?: { enabled: boolean } }>(res);
    expect(body.preChat?.enabled).toBe(false);
  });

  it("a legacy enabled-with-no-fields row degrades to disabled at read time", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, {});
    await db.agent.update({
      where: { id: agent.id },
      // Corrupt/legacy shape the write path now rejects (zod refine) — the
      // public read must fail safe instead of arming a dead form.
      data: { widgetConfig: JSON.stringify({ preChat: { enabled: true, askName: false, askPhone: false } }) },
    });

    const res = await configCall(agent.publicId);
    expect(res.status).toBe(200);
    const body = await jsonOf<{ preChat?: { enabled: boolean } }>(res);
    expect(body.preChat?.enabled).toBe(false);
  });
});

describe("widget session route — config gating (disabled)", () => {
  it("no form data required: the bare handshake still works and stores nothing", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, {});

    const res = await sessionCall(agent.publicId, { visitorId: uniq("visitor") });
    expect(res.status).toBe(200);
    const body = await jsonOf<SessionResponse>(res);
    expect(body.conversationId).toBeTruthy();
    expect(await db.contact.count({ where: { orgId: org.id } })).toBe(0);
    const conv = await db.conversation.findUnique({ where: { id: body.conversationId } });
    expect(conv?.contactId).toBeNull();
  });

  it("supplied PII is DROPPED when the agent never enabled the form", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, {});

    const res = await sessionCall(agent.publicId, {
      visitorId: uniq("visitor"),
      visitorName: "سارة",
      visitorPhone: "+966551234567",
    });
    expect(res.status).toBe(200);
    // The agent did not opt into storing identity — no contact, no link.
    expect(await db.contact.count({ where: { orgId: org.id } })).toBe(0);
    const body = await jsonOf<SessionResponse>(res);
    const conv = await db.conversation.findUnique({ where: { id: body.conversationId } });
    expect(conv?.contactId).toBeNull();
  });

  it("a legacy enabled-but-empty config also drops PII at the session gate", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, {});
    await db.agent.update({
      where: { id: agent.id },
      data: { widgetConfig: JSON.stringify({ preChat: { enabled: true, askName: false, askPhone: false } }) },
    });

    const res = await sessionCall(agent.publicId, {
      visitorId: uniq("visitor"),
      visitorName: "سارة",
      visitorPhone: "+966551234567",
    });
    expect(res.status).toBe(200);
    expect(await db.contact.count({ where: { orgId: org.id } })).toBe(0);
  });
});

describe("widget session route — enabled form creates + links the contact", () => {
  it("name + phone → contact row (WIDGET channel) linked to the fresh conversation", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, {});
    await db.agent.update({ where: { id: agent.id }, data: { widgetConfig: PRECHAT_ON } });

    const res = await sessionCall(agent.publicId, {
      visitorId: uniq("visitor"),
      visitorName: "محمد العتيبي",
      visitorPhone: "+966551234567",
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<SessionResponse & { visitorName?: string; visitorPhone?: string }>(res);
    // PII is never echoed back to the embed.
    expect(body.visitorName).toBeUndefined();
    expect(body.visitorPhone).toBeUndefined();

    const contacts = await db.contact.findMany({ where: { orgId: org.id } });
    expect(contacts).toHaveLength(1);
    expect(contacts[0].name).toBe("محمد العتيبي");
    expect(contacts[0].phone).toBe("+966551234567");
    expect(contacts[0].channel).toBe("WIDGET");

    const conv = await db.conversation.findUnique({ where: { id: body.conversationId } });
    expect(conv?.contactId).toBe(contacts[0].id);
  });

  it("local-format phone is normalized (separators collapse, + prefix added)", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, {});
    await db.agent.update({ where: { id: agent.id }, data: { widgetConfig: PRECHAT_ON } });

    const res = await sessionCall(agent.publicId, {
      visitorId: uniq("visitor"),
      visitorName: "ريم",
      visitorPhone: "055 123-4567",
    });
    expect(res.status).toBe(200);
    const contact = await db.contact.findFirst({ where: { orgId: org.id } });
    expect(contact?.phone).toBe("+0551234567");
  });

  it("an existing org contact with the same phone is REUSED (WhatsApp-ingest continuity)", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, {});
    await db.agent.update({ where: { id: agent.id }, data: { widgetConfig: PRECHAT_ON } });
    // A WhatsApp-sourced contact (no name) already owns the number.
    const existing = await db.contact.create({
      data: { orgId: org.id, phone: "+966551234567", name: null, channel: "WHATSAPP" },
    });

    const res = await sessionCall(agent.publicId, {
      visitorId: uniq("visitor"),
      visitorName: "نورة",
      visitorPhone: "+966551234567",
    });
    expect(res.status).toBe(200);
    // One contact per (org, phone): the thread links the EXISTING row and the
    // blank name is backfilled from the pre-chat submit.
    expect(await db.contact.count({ where: { orgId: org.id } })).toBe(1);
    const body = await jsonOf<SessionResponse>(res);
    const conv = await db.conversation.findUnique({ where: { id: body.conversationId } });
    expect(conv?.contactId).toBe(existing.id);
    const after = await db.contact.findUnique({ where: { id: existing.id } });
    expect(after?.name).toBe("نورة");
  });

  it("a name-only submit reuses the visitor's own contact on repeat sessions", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, {});
    await db.agent.update({
      where: { id: agent.id },
      data: { widgetConfig: JSON.stringify({ preChat: { enabled: true, askName: true, askPhone: false } }) },
    });
    const visitorId = uniq("visitor");

    const first = await sessionCall(agent.publicId, { visitorId, visitorName: "فهد" });
    expect(first.status).toBe(200);
    // Storage cleared / new conversation for the SAME visitor (no phone to
    // match on) — the visitorId key prevents duplicate name-only contacts.
    const second = await sessionCall(agent.publicId, { visitorId, visitorName: "فهد" });
    expect(second.status).toBe(200);
    expect(await db.contact.count({ where: { orgId: org.id } })).toBe(1);
    const contact = await db.contact.findFirst({ where: { orgId: org.id } });
    expect(contact?.name).toBe("فهد");
    expect(contact?.phone).toBeNull();
    const body2 = await jsonOf<SessionResponse>(second);
    const conv2 = await db.conversation.findUnique({ where: { id: body2.conversationId } });
    expect(conv2?.contactId).toBe(contact?.id);
  });

  it("a valid resume pair ignores PII entirely (idempotent handshake, no new contact)", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, {});
    await db.agent.update({ where: { id: agent.id }, data: { widgetConfig: PRECHAT_ON } });

    const first = await jsonOf<SessionResponse>(
      await sessionCall(agent.publicId, { visitorId: uniq("visitor") }),
    );
    const res = await sessionCall(agent.publicId, {
      visitorId: (await db.conversation.findUnique({ where: { id: first.conversationId } }))!.visitorId!,
      conversationId: first.conversationId,
      sessionToken: first.sessionToken,
      visitorName: "متسلل",
      visitorPhone: "+966500000000",
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<SessionResponse>(res);
    expect(body.conversationId).toBe(first.conversationId);
    expect(await db.contact.count({ where: { orgId: org.id } })).toBe(0);
  });
});

describe("widget session route — validation 400s", () => {
  async function seedEnabled() {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, {});
    await db.agent.update({ where: { id: agent.id }, data: { widgetConfig: PRECHAT_ON } });
    return { org, agent };
  }

  it("a too-short phone 400s with VALIDATION", async () => {
    const { agent } = await seedEnabled();
    const res = await sessionCall(agent.publicId, { visitorId: uniq("visitor"), visitorPhone: "12345" });
    expect(res.status).toBe(400);
    const body = await jsonOf<{ code: string }>(res);
    expect(body.code).toBe("VALIDATION");
  });

  it("a non-numeric phone 400s", async () => {
    const { agent } = await seedEnabled();
    const res = await sessionCall(agent.publicId, { visitorId: uniq("visitor"), visitorPhone: "not-a-phone" });
    expect(res.status).toBe(400);
  });

  it("a >15-digit phone 400s (E.164 ceiling)", async () => {
    const { agent } = await seedEnabled();
    const res = await sessionCall(agent.publicId, { visitorId: uniq("visitor"), visitorPhone: "+96655123456789012" });
    expect(res.status).toBe(400);
  });

  it("an over-length name 400s", async () => {
    const { agent } = await seedEnabled();
    const res = await sessionCall(agent.publicId, { visitorId: uniq("visitor"), visitorName: "أ".repeat(81) });
    expect(res.status).toBe(400);
  });

  it("a name made ONLY of bidi overrides 400s (strips to empty)", async () => {
    const { agent } = await seedEnabled();
    const res = await sessionCall(agent.publicId, {
      visitorId: uniq("visitor"),
      visitorName: "\u202E\u202D\u2066",
    });
    expect(res.status).toBe(400);
  });
});

describe("widget session route — bidi-stripped name storage", () => {
  it("Trojan-Source override controls are removed from the stored contact name", async () => {
    const org = await seedOrg();
    const agent = await seedAgent(org.id, {});
    await db.agent.update({ where: { id: agent.id }, data: { widgetConfig: PRECHAT_ON } });

    const res = await sessionCall(agent.publicId, {
      visitorId: uniq("visitor"),
      // RLO + LRI smuggled inside a real name — visually reordered spoof.
      visitorName: "محمد\u202Emod\u2066",
    });
    expect(res.status).toBe(200);
    const contact = await db.contact.findFirst({ where: { orgId: org.id } });
    expect(contact?.name).toBe("محمدmod");
  });
});

describe("widget session route — org isolation basics", () => {
  it("the same phone in two orgs is two contacts, each linked inside its own tenant", async () => {
    const orgA = await seedOrg();
    const orgB = await seedOrg();
    const agentA = await seedAgent(orgA.id, {});
    const agentB = await seedAgent(orgB.id, {});
    await db.agent.update({ where: { id: agentA.id }, data: { widgetConfig: PRECHAT_ON } });
    await db.agent.update({ where: { id: agentB.id }, data: { widgetConfig: PRECHAT_ON } });

    const resA = await sessionCall(agentA.publicId, {
      visitorId: uniq("visitor"),
      visitorName: "أحمد",
      visitorPhone: "+966555555555",
    });
    const resB = await sessionCall(agentB.publicId, {
      visitorId: uniq("visitor"),
      visitorName: "أحمد",
      visitorPhone: "+966555555555",
    });
    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);

    const contactA = await db.contact.findFirst({ where: { orgId: orgA.id } });
    const contactB = await db.contact.findFirst({ where: { orgId: orgB.id } });
    expect(contactA?.id).not.toBe(contactB?.id);

    const bodyA = await jsonOf<SessionResponse>(resA);
    const bodyB = await jsonOf<SessionResponse>(resB);
    const convA = await db.conversation.findUnique({ where: { id: bodyA.conversationId } });
    const convB = await db.conversation.findUnique({ where: { id: bodyB.conversationId } });
    expect(convA?.orgId).toBe(orgA.id);
    expect(convA?.contactId).toBe(contactA?.id);
    expect(convB?.orgId).toBe(orgB.id);
    expect(convB?.contactId).toBe(contactB?.id);
  });

  it("an org-B contact is NEVER matched by org-A's session (phone match is org-scoped)", async () => {
    const orgA = await seedOrg();
    const orgB = await seedOrg();
    const agentA = await seedAgent(orgA.id, {});
    await db.agent.update({ where: { id: agentA.id }, data: { widgetConfig: PRECHAT_ON } });
    // orgB already owns the number — orgA's lookup must not see it.
    const foreign = await db.contact.create({
      data: { orgId: orgB.id, phone: "+966551234567", name: "جهة أخرى", channel: "WHATSAPP" },
    });

    const res = await sessionCall(agentA.publicId, {
      visitorId: uniq("visitor"),
      visitorName: "سلطان",
      visitorPhone: "+966551234567",
    });
    expect(res.status).toBe(200);
    // A NEW contact is created in orgA; the foreign row is untouched.
    const mine = await db.contact.findFirst({ where: { orgId: orgA.id } });
    expect(mine?.id).not.toBe(foreign.id);
    expect(mine?.name).toBe("سلطان");
    const foreignAfter = await db.contact.findUnique({ where: { id: foreign.id } });
    expect(foreignAfter?.name).toBe("جهة أخرى");
  });
});

describe("agentWidgetConfigSchema — preChat write-path refine", () => {
  it("enabled with no fields is rejected (a form with nothing to fill)", () => {
    const parsed = agentWidgetConfigSchema.safeParse({
      preChat: { enabled: true, askName: false, askPhone: false },
    });
    expect(parsed.success).toBe(false);
  });

  it("enabled with at least one field is accepted", () => {
    expect(
      agentWidgetConfigSchema.safeParse({ preChat: { enabled: true, askName: true, askPhone: false } }).success,
    ).toBe(true);
    expect(
      agentWidgetConfigSchema.safeParse({ preChat: { enabled: true, askName: false, askPhone: true } }).success,
    ).toBe(true);
  });

  it("disabled with no fields stays valid (the PII-free default)", () => {
    expect(
      agentWidgetConfigSchema.safeParse({ preChat: { enabled: false, askName: false, askPhone: false } }).success,
    ).toBe(true);
  });

  it("absent preChat stays valid (legacy rows PATCH untouched)", () => {
    expect(agentWidgetConfigSchema.safeParse({ color: "#0f766e" }).success).toBe(true);
  });
});
