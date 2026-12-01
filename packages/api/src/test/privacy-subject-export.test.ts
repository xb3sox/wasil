/**
 * Issue #76 (export only): PDPL data-subject preview + export. Routes go
 * through `appRouter` with real sessions; attachment signing is stubbed.
 * Read-only: no test here deletes a subject.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { auth } from "@workspace/auth/server";
import { and, eq, inArray } from "@workspace/db";
import {
  agent,
  agentTool,
  appointmentRequest,
  auditEvent,
  channelConnection,
  contact,
  conversation,
  lead,
  message,
  messageAttachment,
  messageFeedback,
  notification,
  organization,
  toolInvocation,
  unresolvedInquiry,
  user,
  whatsappOptOut,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";

import { appRouter } from "../index";
import {
  EXPORT_CURSOR_TTL_MS,
  EXPORTED_FIELDS,
  exportSubject,
  idsWithinBudget,
  phoneDigitCandidates,
  selectedFields,
} from "../modules/privacy/subject";

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const userIds: string[] = [];
const orgIds: string[] = [];

interface Actor {
  id: string;
  cookie: string;
}

async function signIn(label: string): Promise<Actor> {
  const email = `i76x-${label}-${RUN_ID}@example.com`;
  const signUp = await auth.api.signUpEmail({
    body: { email, password: PASSWORD, name: label },
  });
  userIds.push(signUp.user.id);
  await db
    .update(user)
    .set({ emailVerified: true })
    .where(eq(user.id, signUp.user.id));
  const res = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  // Without the cookie cache, every request reads the user row.
  const cookie = res.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .filter((entry) => !entry?.includes("session_data"))
    .join("; ");
  return { id: signUp.user.id, cookie };
}

function call(actor: Actor | null, path: string, body: unknown) {
  return Promise.resolve(
    appRouter.request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: {
        ...(actor ? { cookie: actor.cookie } : {}),
        origin: ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    }),
  );
}

async function json<T = Record<string, unknown>>(
  res: Response | Promise<Response>,
  status: number,
): Promise<T> {
  const r = await res;
  const text = await r.text();
  expect({ status: r.status, text }).toMatchObject({ status });
  return JSON.parse(text) as T;
}

async function createOrg(owner: Actor, slug: string): Promise<string> {
  const res = await call(owner, "/api/auth/organization/create", {
    name: slug,
    slug,
  });
  const { id } = await json<{ id: string }>(res, 200);
  orgIds.push(id);
  return id;
}

const byText = (a: string, b: string) => a.localeCompare(b);

const privacy = (orgId: string, action: string) =>
  `/api/organizations/${orgId}/privacy/subject/${action}`;

interface Selection {
  contactIds: string[];
  conversationIds: string[];
  leadIds: string[];
}

interface Candidate {
  kind: "contact" | "conversation" | "lead";
  id: string;
  matchedBy: string;
}

interface Preview {
  found: boolean;
  candidates: Candidate[];
  selection: Selection | null;
  counts: Record<string, number> | null;
}

interface ExportFile {
  format: string;
  receiptId: string;
  counts: Record<string, number>;
  next: string | null;
  data: Record<string, Record<string, unknown>[]>;
}

/** Every candidate of a preview, as a pick. */
function pickAll(candidates: Candidate[]): Selection {
  const of = (kind: Candidate["kind"]) =>
    candidates.filter((row) => row.kind === kind).map((row) => row.id);
  return {
    contactIds: of("contact"),
    conversationIds: of("conversation"),
    leadIds: of("lead"),
  };
}

let ownerA: Actor;
let adminA: Actor;
let memberA: Actor;
let unverifiedOwnerA: Actor;
let ownerB: Actor;
let orgA: string;
let orgB: string;
let agentA: string;
let agentB: string;
let connectionA: string;
let toolA: string;

interface Subject {
  email: string;
  phone: string;
  name: string;
  contactId: string;
  conversationIds: string[];
  leadIds: string[];
}

async function seedConversation(
  workspaceId: string,
  agentId: string,
  values: Partial<typeof conversation.$inferInsert> = {},
) {
  const [row] = await db
    .insert(conversation)
    .values({
      workspaceId,
      agentId,
      visitorId: `vis-${crypto.randomUUID().slice(0, 8)}`,
      channel: "widget",
      ...values,
    })
    .returning();
  return row!;
}

async function seedMessage(conversationId: string, content: string) {
  const [row] = await db
    .insert(message)
    .values({ conversationId, senderType: "visitor", content })
    .returning();
  return row!;
}

async function seedAttachment(
  workspaceId: string,
  agentId: string,
  conversationId: string,
  keyWorkspaceId = workspaceId,
  messageId: string | null = null,
) {
  const id = crypto.randomUUID();
  const storagePath = `workspaces/${keyWorkspaceId}/conversations/${conversationId}/attachments/${id}.png`;
  await db.insert(messageAttachment).values({
    id,
    workspaceId,
    agentId,
    conversationId,
    messageId,
    filename: "id-card.png",
    mimeType: "image/png",
    sizeBytes: 10,
    sha256: "0".repeat(64),
    storagePath,
    visionSummary: "STAFF-ONLY vision summary",
  });
  return { id, storagePath };
}

/**
 * A subject in workspace A spread over every store, all owned by one
 * contact (by foreign key): two widget threads, a WhatsApp thread, a lead
 * with the email and one with the phone in local format, an appointment,
 * CSAT, feedback, attachments, an opt-out, notifications, a tool call and
 * an unresolved question.
 */
async function seedSubject(label: string): Promise<Subject> {
  const tag = `${label}-${RUN_ID}-${crypto.randomUUID().slice(0, 4)}`;
  const email = `Subject.${tag}@Example.com`;
  const local = `05${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const phone = `+966${local.slice(1)}`;
  const name = `Person ${tag}`;
  const visitorId = `vis-subject-${tag}`;

  const [c] = await db
    .insert(contact)
    .values({
      workspaceId: orgA,
      name,
      email: email.toLowerCase(),
      phone,
      visitorId,
      channel: "widget",
    })
    .returning();
  const linked = await seedConversation(orgA, agentA, {
    contactId: c!.id,
    visitorId,
    csatRating: "up",
    csatAt: new Date(),
    escalatedTo: `${email.toLowerCase()}:unsubscribed`,
    aiSummary: "STAFF-ONLY summary",
    escalationReason: "STAFF-ONLY reason",
  });
  const unlinked = await seedConversation(orgA, agentA, {
    contactId: c!.id,
    visitorId,
  });
  const whatsapp = await seedConversation(orgA, agentA, {
    contactId: c!.id,
    channel: "whatsapp",
    visitorId: `wa-thread-${tag}`,
  });
  const m1 = await seedMessage(linked.id, `Hi, I am ${name}`);
  // Replies that reached the visitor are theirs too.
  await db.insert(message).values([
    { conversationId: linked.id, senderType: "agent", content: "AI reply" },
    // An empty assistant turn (saved, never shown): not the visitor's.
    { conversationId: unlinked.id, senderType: "agent", content: " " },
    {
      conversationId: unlinked.id,
      senderType: "human",
      content: "Staff reply",
      deliveryStatus: "delivered",
    },
  ]);
  // Staff-only rows on the thread: never exported or counted, nor a staff
  // reply that never went out.
  await db.insert(message).values([
    {
      conversationId: whatsapp.id,
      senderType: "human",
      content: "STAFF-ONLY: template that failed",
      deliveryStatus: "failed",
    },
    {
      conversationId: linked.id,
      senderType: "note",
      content: "STAFF-ONLY: third party Fatima called about this",
    },
    {
      conversationId: linked.id,
      senderType: "system",
      content: "STAFF-ONLY: handed off",
    },
  ]);
  const m2 = await seedMessage(unlinked.id, `My number is ${local}`);
  await seedMessage(whatsapp.id, "Hello from WhatsApp");
  await db.insert(messageFeedback).values({
    workspaceId: orgA,
    agentId: agentA,
    conversationId: linked.id,
    messageId: m1.id,
    rating: "down",
    comment: "not helpful",
  });
  // Sent with the visitor's messages, plus one staff upload never sent
  // (staff-only: not exported or counted).
  await seedAttachment(orgA, agentA, linked.id, orgA, m1.id);
  await seedAttachment(orgA, agentA, unlinked.id, orgA, m2.id);
  await db.insert(messageAttachment).values({
    workspaceId: orgA,
    agentId: agentA,
    conversationId: linked.id,
    filename: "STAFF-ONLY-internal.pdf",
    mimeType: "application/pdf",
    sizeBytes: 10,
    sha256: "1".repeat(64),
    storagePath: `workspaces/${orgA}/conversations/${linked.id}/attachments/${crypto.randomUUID()}.pdf`,
  });

  const [l1] = await db
    .insert(lead)
    .values({
      workspaceId: orgA,
      agentId: agentA,
      conversationId: linked.id,
      contactId: c!.id,
      visitorId,
      name,
      email: email.toLowerCase(),
      notes: "STAFF-ONLY: VIP, owes invoice",
    })
    .returning();
  // The contact's phone stored in local format (lookups use E.164).
  const [l2] = await db
    .insert(lead)
    .values({
      workspaceId: orgA,
      agentId: agentA,
      contactId: c!.id,
      visitorId: `other-${tag}`,
      phone: local,
    })
    .returning();
  await db.insert(appointmentRequest).values({
    workspaceId: orgA,
    agentId: agentA,
    conversationId: linked.id,
    contactId: c!.id,
    service: "cleaning",
    notes: "STAFF-ONLY: call back after 5",
  });
  await db.insert(notification).values([
    {
      workspaceId: orgA,
      type: "lead",
      title: `STAFF-ONLY New lead: ${name}`,
      resourceRef: l2!.id,
    },
    {
      workspaceId: orgA,
      type: "escalation",
      title: "Handoff",
      resourceRef: unlinked.id,
    },
  ]);
  await db.insert(whatsappOptOut).values({
    workspaceId: orgA,
    connectionId: connectionA,
    contactId: c!.id,
    optedOut: true,
    eventAt: new Date(),
    keyword: "STOP",
  });
  await db.insert(unresolvedInquiry).values({
    workspaceId: orgA,
    agentId: agentA,
    normalizedQuestion: `q ${tag}`,
    sampleQuestion: `Can ${name} get a refund?`,
    lastConversationId: unlinked.id,
  });
  await db.insert(toolInvocation).values({
    workspaceId: orgA,
    agentId: agentA,
    toolId: toolA,
    conversationId: linked.id,
    status: "executed",
    riskLevel: "read",
    inputArgs: { phone },
  });

  return {
    email,
    phone,
    name,
    contactId: c!.id,
    conversationIds: [linked.id, unlinked.id, whatsapp.id],
    leadIds: [l1!.id, l2!.id],
  };
}

const FULL_COUNTS = {
  contacts: 1,
  conversations: 3,
  messages: 5,
  attachments: 2,
  leads: 2,
  appointments: 1,
  feedback: 1,
  whatsappOptOuts: 1,
};

async function exportEvents(workspaceId: string) {
  return db
    .select()
    .from(auditEvent)
    .where(
      and(
        eq(auditEvent.workspaceId, workspaceId),
        eq(auditEvent.action, "privacy.subject_exported"),
      ),
    )
    .orderBy(auditEvent.sequenceNumber);
}

/** Every id across every section of an export page. */
function idsOf(file: Pick<ExportFile, "data">): Set<string> {
  const ids = new Set<string>();
  for (const rows of Object.values(file.data)) {
    for (const row of rows) ids.add(String(row.id));
  }
  return ids;
}

beforeAll(async () => {
  [ownerA, adminA, memberA, unverifiedOwnerA, ownerB] = await Promise.all([
    signIn("owner-a"),
    signIn("admin-a"),
    signIn("member-a"),
    signIn("unverified-a"),
    signIn("owner-b"),
  ]);
  orgA = await createOrg(ownerA, `i76x-a-${RUN_ID}`);
  orgB = await createOrg(ownerB, `i76x-b-${RUN_ID}`);
  await auth.api.addMember({
    body: { userId: adminA.id, organizationId: orgA, role: "admin" },
  });
  await auth.api.addMember({
    body: { userId: memberA.id, organizationId: orgA, role: "member" },
  });
  await auth.api.addMember({
    body: { userId: unverifiedOwnerA.id, organizationId: orgA, role: "owner" },
  });
  // Signed in while verified; the email is unverified from now on.
  await db
    .update(user)
    .set({ emailVerified: false })
    .where(eq(user.id, unverifiedOwnerA.id));
  const [a] = await db
    .insert(agent)
    .values({ workspaceId: orgA, name: "A", slug: `i76x-a-${RUN_ID}` })
    .returning();
  agentA = a!.id;
  const [b] = await db
    .insert(agent)
    .values({ workspaceId: orgB, name: "B", slug: `i76x-b-${RUN_ID}` })
    .returning();
  agentB = b!.id;
  const [conn] = await db
    .insert(channelConnection)
    .values({
      workspaceId: orgA,
      agentId: agentA,
      phoneNumberId: `i76x-pn-${RUN_ID}`,
    })
    .returning();
  connectionA = conn!.id;
  const [tool] = await db
    .insert(agentTool)
    .values({
      workspaceId: orgA,
      agentId: agentA,
      name: "lookup",
      displayName: "Lookup",
      description: "test",
      kind: "http_action",
      riskLevel: "read",
      inputSchema: { properties: {} },
      config: {
        kind: "http_action",
        method: "GET",
        urlTemplate: "https://tool.test/x",
        allowedHosts: ["tool.test"],
      },
    })
    .returning();
  toolA = tool!.id;
}, 60_000);

afterAll(async () => {
  if (orgIds.length) {
    await db.delete(organization).where(inArray(organization.id, orgIds));
  }
  if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
});

describe("phone matching", () => {
  it("matches a Saudi local number and its E.164 form, Arabic digits too", () => {
    expect(phoneDigitCandidates("+966 50 123 4567")).toEqual([
      "966501234567",
      "0501234567",
    ]);
    expect(phoneDigitCandidates("٠٥٠١٢٣٤٥٦٧")).toEqual([
      "0501234567",
      "966501234567",
    ]);
    expect(phoneDigitCandidates("00966501234567")).toContain("0501234567");
    expect(phoneDigitCandidates("not a phone")).toEqual([]);
  });

  it("finds a phone stored in Arabic-Indic digits by either digit set", async () => {
    const tag = String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
    const ascii = `05${tag}`;
    const arabic = ascii.replace(/[0-9]/g, (d) =>
      String.fromCharCode(0x0660 + Number(d)),
    );
    await db.insert(lead).values({
      workspaceId: orgA,
      agentId: agentA,
      visitorId: `ar-${tag}`,
      phone: arabic,
    });
    for (const value of [ascii, arabic, `+966${ascii.slice(1)}`]) {
      const { candidates } = await json<Preview>(
        call(ownerA, privacy(orgA, "preview"), {
          lookup: { type: "phone", value },
        }),
        200,
      );
      expect({ value, leads: candidates.length }).toEqual({ value, leads: 1 });
    }
  });
});

describe("exported fields", () => {
  it("every queried field is in the allowlist table, with a reason, and nothing else is", () => {
    const selected = selectedFields();
    expect(Object.keys(selected).sort(byText)).toEqual(
      Object.keys(EXPORTED_FIELDS).sort(byText),
    );
    for (const [section, reasons] of Object.entries(EXPORTED_FIELDS)) {
      expect({ section, fields: [...selected[section]!].sort(byText) }).toEqual(
        { section, fields: Object.keys(reasons).sort(byText) },
      );
      for (const reason of Object.values(reasons)) {
        expect(reason.length).toBeGreaterThan(5);
      }
    }
  });
});

describe("export size bound", () => {
  it("takes the leading rows that fit the page budget, and one oversized row on an empty page", () => {
    const rows = [
      { id: "a", bytes: 40 },
      { id: "b", bytes: "50" },
      { id: "c", bytes: 20 },
      { id: "d", bytes: null },
    ];
    expect(idsWithinBudget(rows, 100)).toEqual({ ids: ["a", "b"], bytes: 90 });
    expect(idsWithinBudget(rows, 1_000).ids).toEqual(["a", "b", "c", "d"]);
    expect(idsWithinBudget(rows, 10).ids).toEqual([]);
    expect(idsWithinBudget(rows, 10, true)).toEqual({ ids: ["a"], bytes: 40 });
  });
});

describe("access", () => {
  it("only verified owners and admins of the workspace reach the routes", async () => {
    const s = await seedSubject("access");
    const body = { lookup: { type: "contactId", value: s.contactId } };
    for (const action of ["preview", "export"]) {
      const path = privacy(orgA, action);
      await json(call(null, path, body), 401);
      await json(call(memberA, path, body), 403);
      await json(call(unverifiedOwnerA, path, body), 403);
      // Workspace B's owner cannot use A's routes.
      await json(call(ownerB, path, body), 403);
    }
    const before = (await exportEvents(orgA)).length;
    const preview = await json<Preview>(
      call(adminA, privacy(orgA, "preview"), body),
      200,
    );
    expect(preview.found).toBe(true);
    await json(call(adminA, privacy(orgA, "export"), body), 200);
    // Only the admin's export was audited.
    const events = (await exportEvents(orgA)).slice(before);
    expect(events.map((e) => e.actorId)).toEqual([adminA.id]);
  });
});

describe("export", () => {
  it("exports everything held about the subject with an attachment manifest, audited by record ids only", async () => {
    const s = await seedSubject("export");
    const lookup = { type: "email", value: s.email };
    const listed = await json<Preview>(
      call(adminA, privacy(orgA, "preview"), { lookup }),
      200,
    );
    // By email: the contact and the lead with that email are the
    // candidates (the handoff thread has a contact, so it is not one);
    // nothing is counted yet.
    expect(listed.selection).toBeNull();
    expect(listed.counts).toBeNull();
    expect(listed.candidates.map((c) => c.kind).sort(byText)).toEqual([
      "contact",
      "lead",
    ]);
    const select = pickAll(listed.candidates);
    const preview = await json<Preview>(
      call(adminA, privacy(orgA, "preview"), { lookup, select }),
      200,
    );
    expect(preview.counts).toEqual(FULL_COUNTS);

    const res = await call(adminA, privacy(orgA, "export"), { lookup, select });
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="subject-export-[\w-]+\.json"$/,
    );
    expect(res.headers.get("cache-control")).toBe("no-store");
    const file = await json<ExportFile>(res, 200);
    expect(file.format).toBe("wasil-subject-export-v1");
    expect(file.next).toBeNull();
    expect(file.counts).toEqual(FULL_COUNTS);
    for (const [section, n] of Object.entries(FULL_COUNTS)) {
      expect({ section, n: file.data[section]?.length }).toEqual({
        section,
        n,
      });
    }
    expect(file.data.contacts![0]).toMatchObject({
      email: s.email.toLowerCase(),
    });
    expect(
      file.data.conversations!.map((c) => String(c.id)).sort(byText),
    ).toEqual([...s.conversationIds].sort(byText));
    expect(file.data.leads!.map((l) => String(l.id)).sort(byText)).toEqual(
      [...s.leadIds].sort(byText),
    );
    // Internal fields stay out: message / lead metadata (internal links)
    // and thread keys (a WhatsApp one embeds connection and contact ids).
    for (const row of [...file.data.messages!, ...file.data.leads!]) {
      expect(row).not.toHaveProperty("metadata");
    }
    for (const row of [...file.data.contacts!, ...file.data.conversations!]) {
      expect(row).not.toHaveProperty("visitorId");
    }
    expect(JSON.stringify(file)).not.toContain("wa-thread-");
    for (const [section, rows] of Object.entries(file.data)) {
      const allowed = Object.keys(
        EXPORTED_FIELDS[section as keyof typeof EXPORTED_FIELDS] ?? {},
      ).sort(byText);
      for (const row of rows) {
        expect({ section, keys: Object.keys(row).sort(byText) }).toEqual({
          section,
          keys: allowed,
        });
      }
    }
    // Staff-only content stays out: internal notes and state events,
    // notifications, staff notes on leads / appointments, AI summaries,
    // attachment vision summaries.
    expect(JSON.stringify(file)).not.toContain("STAFF-ONLY");
    expect(file.data.attachments).toHaveLength(2);
    expect(file.data).not.toHaveProperty("notifications");
    // Assistant and delivered staff replies are included.
    expect(
      file.data.messages!.map((m) => String(m.senderType)).sort(byText),
    ).toEqual(["agent", "human", "visitor", "visitor", "visitor"]);
    expect(
      file.data.messages!.every((m) =>
        ["visitor", "agent", "human"].includes(String(m.senderType)),
      ),
    ).toBe(true);
    for (const row of [...file.data.leads!, ...file.data.appointments!]) {
      expect(row).not.toHaveProperty("notes");
    }
    for (const row of file.data.leads!)
      expect(row).not.toHaveProperty("status");
    for (const row of file.data.conversations!) {
      expect(row).not.toHaveProperty("status");
      expect(row).not.toHaveProperty("handlingMode");
      expect(row).not.toHaveProperty("aiSummary");
      expect(row).not.toHaveProperty("escalationReason");
    }
    // Attachments are metadata only: no storage key, no bearer URL.
    for (const attachment of file.data.attachments!) {
      expect(Object.keys(attachment).sort(byText)).toEqual(
        [
          "conversationId",
          "createdAt",
          "filename",
          "id",
          "messageId",
          "mimeType",
          "sha256",
          "sizeBytes",
        ].sort(byText),
      );
    }
    expect(JSON.stringify(file)).not.toContain("workspaces/");
    // The handoff email and its unsubscribe state are the subject's data.
    expect(file.data.conversations!.map((row) => row.escalatedTo)).toContain(
      `${s.email.toLowerCase()}:unsubscribed`,
    );

    const exported = (await exportEvents(orgA)).find(
      (e) => e.resourceId === file.receiptId,
    );
    expect(exported).toMatchObject({
      action: "privacy.subject_exported",
      resourceType: "data_subject",
      actorId: adminA.id,
      diff: {
        lookupType: "email",
        counts: file.counts,
        subject: {
          contactIds: [...select.contactIds].sort(),
          conversationIds: [...select.conversationIds].sort(),
          leadIds: [...select.leadIds].sort(),
        },
      },
    });
    // The typed identifier and the person's details never reach the log,
    // nor request metadata.
    expect(exported!.ipAddress).toBeNull();
    expect(exported!.userAgent).toBeNull();
    const serialized = JSON.stringify(exported).toLowerCase();
    for (const value of [s.email, s.phone, s.phone.slice(1), s.name]) {
      expect(serialized).not.toContain(value.toLowerCase());
    }
  });

  it("a tiny page budget still delivers every row of every section exactly once", async () => {
    const s = await seedSubject("tiny-pages");
    const actorA = { workspaceId: orgA, userId: ownerA.id };
    const lookup = { type: "contactId" as const, value: s.contactId };
    const before = (await exportEvents(orgA)).length;
    const seen: Record<string, Set<string>> = {};
    let cursor: string | undefined;
    let counts: Record<string, number> = {};
    let pages = 0;
    for (;;) {
      const page = await exportSubject(actorA, lookup, {
        budgetBytes: 300,
        continueFrom: cursor,
      });
      pages += 1;
      counts = { ...page!.counts };
      for (const [section, rows] of Object.entries(page!.data)) {
        const ids = (seen[section] ??= new Set<string>());
        for (const row of rows) {
          const id = String(row.id);
          expect(ids.has(id)).toBe(false);
          ids.add(id);
        }
      }
      if (!page!.next) break;
      cursor = page!.next;
      expect(pages).toBeLessThan(200);
    }
    expect(pages).toBeGreaterThan(5);
    expect(counts).toEqual(FULL_COUNTS);
    // One audit event per page: who, which records, first / last page.
    const events = (await exportEvents(orgA)).slice(before);
    expect(events).toHaveLength(pages);
    for (const [i, event] of events.entries()) {
      expect(event).toMatchObject({
        actorId: ownerA.id,
        diff: {
          lookupType: "contactId",
          subject: {
            contactIds: [s.contactId],
            conversationIds: [],
            leadIds: [],
          },
          continued: i > 0,
          complete: i === pages - 1,
        },
      });
    }
    for (const [section, n] of Object.entries(counts)) {
      expect({ section, n: seen[section]?.size ?? 0 }).toEqual({ section, n });
    }
  });

  it("keeps each page's rows, as sent, within the byte budget", async () => {
    const s = await seedSubject("budget");
    const actorA = { workspaceId: orgA, userId: ownerA.id };
    const lookup = { type: "contactId" as const, value: s.contactId };
    const budget = 1_500;
    let cursor: string | undefined;
    let pages = 0;
    for (;;) {
      const page = await exportSubject(actorA, lookup, {
        budgetBytes: budget,
        continueFrom: cursor,
      });
      pages += 1;
      const rows = Object.values(page!.data).flat();
      const bytes = rows.reduce(
        (n, row) => n + Buffer.byteLength(JSON.stringify(row)),
        0,
      );
      // Only a single row larger than the budget may exceed it.
      if (rows.length > 1) expect(bytes).toBeLessThanOrEqual(budget);
      if (!page!.next) break;
      cursor = page!.next;
      expect(pages).toBeLessThan(50);
    }
    expect(pages).toBeGreaterThan(1);
  });

  it("finds a contactless conversation by the handoff email it holds", async () => {
    const tag = crypto.randomUUID().slice(0, 8);
    const email = `Handoff-${tag}-${RUN_ID}@Example.com`;
    const conv = await seedConversation(orgA, agentA, {
      // Stored as the visitor typed it (mixed case).
      escalatedTo: `${email}:unsubscribed`,
    });
    await seedMessage(conv.id, "please email me");
    const lookup = { type: "email", value: email.toLowerCase() };
    const listed = await json<Preview>(
      call(ownerA, privacy(orgA, "preview"), { lookup }),
      200,
    );
    expect(listed.candidates).toEqual([
      expect.objectContaining({
        kind: "conversation",
        id: conv.id,
        matchedBy: "handoffEmail",
      }),
    ]);
    const file = await json<ExportFile>(
      call(ownerA, privacy(orgA, "export"), {
        lookup,
        select: pickAll(listed.candidates),
      }),
      200,
    );
    expect(file.counts).toMatchObject({ conversations: 1, messages: 1 });
  });

  it("a contact id covers what the contact owns; a conversation id only that thread", async () => {
    const s = await seedSubject("lookups");
    const byContact = await json<Preview>(
      call(ownerA, privacy(orgA, "preview"), {
        lookup: { type: "contactId", value: s.contactId },
      }),
      200,
    );
    expect(byContact.counts).toEqual(FULL_COUNTS);
    // A conversation id is exactly that thread: never its contact or sibling
    // threads, not even as a candidate.
    const threadLookup = {
      type: "conversationId",
      value: s.conversationIds[0]!,
    };
    const byThread = await json<Preview>(
      call(ownerA, privacy(orgA, "preview"), { lookup: threadLookup }),
      200,
    );
    expect(byThread.counts).toMatchObject({
      contacts: 0,
      conversations: 1,
      leads: 0,
      whatsappOptOuts: 0,
    });
    expect(byThread.candidates).toEqual([
      expect.objectContaining({
        kind: "conversation",
        id: s.conversationIds[0],
        matchedBy: "id",
      }),
    ]);
    const file = await json<ExportFile>(
      call(ownerA, privacy(orgA, "export"), { lookup: threadLookup }),
      200,
    );
    expect(file.data.conversations!.map((c) => c.id)).toEqual([
      s.conversationIds[0],
    ]);
    expect(file.data.contacts).toEqual([]);
    // Tool arguments and results are never exported (not attributable).
    expect(file.data).not.toHaveProperty("toolInvocations");
  });

  it("returns 404 for an unknown subject and writes no audit event", async () => {
    const before = (await exportEvents(orgA)).length;
    await json(
      call(ownerA, privacy(orgA, "export"), {
        lookup: { type: "email", value: `nobody-${RUN_ID}@example.com` },
      }),
      404,
    );
    expect(await exportEvents(orgA)).toHaveLength(before);
  });
});

describe("query failures", () => {
  it("never echo the typed identifier to the caller or the logs", async () => {
    const email = `secret-${RUN_ID}@example.com`;
    const errorLog = vi.spyOn(logger, "error");
    // A query error message carries its bound parameters.
    const transaction = vi
      .spyOn(db, "transaction")
      .mockRejectedValueOnce(
        new Error(`Failed query: select 1 params: ${email}`),
      );
    try {
      const res = await call(ownerA, privacy(orgA, "preview"), {
        lookup: { type: "email", value: email },
      });
      const text = await res.text();
      expect(res.status).toBe(500);
      expect(text).not.toContain(email);
      expect(transaction).toHaveBeenCalled();
      const logged = errorLog.mock.calls
        .flat()
        .map((arg) =>
          arg instanceof Error
            ? `${arg.message} ${String(arg.cause)}`
            : JSON.stringify(arg),
        )
        .join(" | ");
      expect(logged).toContain("privacy.subject_failed");
      expect(logged).not.toContain(email);
    } finally {
      transaction.mockRestore();
      errorLog.mockRestore();
    }
  });
});

describe("one person, never a second one", () => {
  it("two people sharing a phone stay separate: by id exactly that record, by phone a pick", async () => {
    const tag = String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
    const local = `05${tag}`;
    // A contact with the E.164 form and someone else's lead with the local
    // form of the same number (a family phone).
    const [mine] = await db
      .insert(contact)
      .values({
        workspaceId: orgA,
        name: "Mine",
        phone: `+966${local.slice(1)}`,
      })
      .returning();
    const myThread = await seedConversation(orgA, agentA, {
      contactId: mine!.id,
    });
    await seedMessage(myThread.id, "my message");
    const theirThread = await seedConversation(orgA, agentA);
    await seedMessage(theirThread.id, "their message");
    const [theirs] = await db
      .insert(lead)
      .values({
        workspaceId: orgA,
        agentId: agentA,
        visitorId: theirThread.visitorId,
        name: "Theirs",
        phone: local,
        conversationId: theirThread.id,
      })
      .returning();

    // By contact id: exactly that contact and what it owns.
    const byId = await json<ExportFile>(
      call(ownerA, privacy(orgA, "export"), {
        lookup: { type: "contactId", value: mine!.id },
      }),
      200,
    );
    expect(byId.counts).toMatchObject({
      contacts: 1,
      conversations: 1,
      messages: 1,
      leads: 0,
    });

    // By phone (Arabic digits too): both are candidates; no export without
    // a pick.
    const arabic = local.replace(/[0-9]/g, (d) =>
      String.fromCharCode(0x0660 + Number(d)),
    );
    for (const value of [local, arabic]) {
      const lookup = { type: "phone", value };
      const listed = await json<Preview>(
        call(ownerA, privacy(orgA, "preview"), { lookup }),
        200,
      );
      expect(listed.selection).toBeNull();
      expect(listed.candidates.map((c) => c.id).sort(byText)).toEqual(
        // Only records holding the number: never the lead's conversation.
        [mine!.id, theirs!.id].sort(byText),
      );
      const refused = await json<{ code: string }>(
        call(ownerA, privacy(orgA, "export"), { lookup }),
        400,
      );
      expect(refused.code).toBe("privacy.selection_required");
    }
    // Picking the contact exports only that person.
    const picked = await json<ExportFile>(
      call(ownerA, privacy(orgA, "export"), {
        lookup: { type: "phone", value: local },
        select: { contactIds: [mine!.id], conversationIds: [], leadIds: [] },
      }),
      200,
    );
    const ids = idsOf(picked);
    expect(ids.has(myThread.id)).toBe(true);
    expect(ids.has(theirThread.id)).toBe(false);
    expect(ids.has(theirs!.id)).toBe(false);
    expect(picked.data.messages!.map((m) => m.content)).toEqual(["my message"]);
  });

  it("a lead or appointment comes only through a picked contact, never through a thread", async () => {
    const [me] = await db
      .insert(contact)
      .values({ workspaceId: orgA, name: "Me" })
      .returning();
    const [other] = await db
      .insert(contact)
      .values({ workspaceId: orgA, name: "Other", email: "other@example.com" })
      .returning();
    const thread = await seedConversation(orgA, agentA, { contactId: me!.id });
    const leads = await db
      .insert(lead)
      .values([
        // Names someone else: not this thread's person.
        {
          workspaceId: orgA,
          agentId: agentA,
          visitorId: thread.visitorId,
          conversationId: thread.id,
          contactId: other!.id,
          name: "Other",
        },
        // Names no contact: captured in this thread.
        {
          workspaceId: orgA,
          agentId: agentA,
          visitorId: thread.visitorId,
          conversationId: thread.id,
          name: "Unnamed",
        },
      ])
      .returning();
    const [otherAppointment] = await db
      .insert(appointmentRequest)
      .values({
        workspaceId: orgA,
        agentId: agentA,
        conversationId: thread.id,
        contactId: other!.id,
        service: "other's booking",
      })
      .returning();
    for (const lookup of [
      { type: "conversationId", value: thread.id },
      { type: "contactId", value: me!.id },
    ]) {
      const file = await json<ExportFile>(
        call(ownerA, privacy(orgA, "export"), { lookup }),
        200,
      );
      const ids = idsOf(file);
      expect(ids.has(leads[0]!.id)).toBe(false);
      // A contactless lead on the thread may be someone else's form.
      expect(ids.has(leads[1]!.id)).toBe(false);
      expect(ids.has(otherAppointment!.id)).toBe(false);
      expect(JSON.stringify(file)).not.toContain("other@example.com");
    }
  });

  it("a contactless thread brings its contactless leads and appointments only", async () => {
    const thread = await seedConversation(orgA, agentA);
    await seedMessage(thread.id, "book me in");
    const [someone] = await db
      .insert(contact)
      .values({ workspaceId: orgA, name: "Someone" })
      .returning();
    const leads = await db
      .insert(lead)
      .values([
        {
          workspaceId: orgA,
          agentId: agentA,
          visitorId: thread.visitorId,
          conversationId: thread.id,
          name: "Visitor",
        },
        {
          workspaceId: orgA,
          agentId: agentA,
          visitorId: thread.visitorId,
          conversationId: thread.id,
          contactId: someone!.id,
          name: "Someone",
        },
      ])
      .returning();
    const [appt] = await db
      .insert(appointmentRequest)
      .values({
        workspaceId: orgA,
        agentId: agentA,
        conversationId: thread.id,
        service: "cleaning",
      })
      .returning();
    const file = await json<ExportFile>(
      call(ownerA, privacy(orgA, "export"), {
        lookup: { type: "conversationId", value: thread.id },
      }),
      200,
    );
    const ids = idsOf(file);
    expect(ids.has(leads[0]!.id)).toBe(true);
    expect(ids.has(appt!.id)).toBe(true);
    expect(ids.has(leads[1]!.id)).toBe(false);
    expect(file.counts).toMatchObject({ leads: 1, appointments: 1 });
  });

  it("exports a handoff email only when it is the person's own, and customer-visible appointment states only", async () => {
    const tag = crypto.randomUUID().slice(0, 8);
    const own = `own-${tag}-${RUN_ID}@example.com`;
    const [me] = await db
      .insert(contact)
      .values({ workspaceId: orgA, name: "Me", email: own })
      .returning();
    const mine = await seedConversation(orgA, agentA, {
      contactId: me!.id,
      escalatedTo: `${own}:unsubscribed`,
    });
    const typedOther = await seedConversation(orgA, agentA, {
      contactId: me!.id,
      escalatedTo: `someone-else-${tag}@example.com`,
    });
    await db.insert(appointmentRequest).values([
      {
        workspaceId: orgA,
        agentId: agentA,
        contactId: me!.id,
        conversationId: mine.id,
        status: "completed",
      },
      {
        workspaceId: orgA,
        agentId: agentA,
        contactId: me!.id,
        conversationId: mine.id,
        status: "confirmed",
      },
    ]);
    const file = await json<ExportFile>(
      call(ownerA, privacy(orgA, "export"), {
        lookup: { type: "contactId", value: me!.id },
      }),
      200,
    );
    const handoff = Object.fromEntries(
      file.data.conversations!.map((c) => [c.id, c.escalatedTo]),
    );
    expect(handoff[mine.id]).toBe(`${own}:unsubscribed`);
    expect(handoff[typedOther.id]).toBeNull();
    expect(JSON.stringify(file)).not.toContain(`someone-else-${tag}`);
    expect(
      file.data
        .appointments!.map((a) => a.status)
        .sort((a, b) => String(a).localeCompare(String(b))),
    ).toEqual(["confirmed", null]);
  });

  it("a shared mailbox (another visitor's handoff email) is never pulled in through the contact", async () => {
    const tag = crypto.randomUUID().slice(0, 8);
    const email = `family-${tag}-${RUN_ID}@example.com`;
    const [mine] = await db
      .insert(contact)
      .values({ workspaceId: orgA, name: "Mine", email })
      .returning();
    await seedConversation(orgA, agentA, { contactId: mine!.id });
    const theirs = await seedConversation(orgA, agentA, { escalatedTo: email });
    const file = await json<ExportFile>(
      call(ownerA, privacy(orgA, "export"), {
        lookup: { type: "contactId", value: mine!.id },
      }),
      200,
    );
    expect(idsOf(file).has(theirs.id)).toBe(false);
  });

  it("a handoff email never makes a thread with a contact a candidate", async () => {
    const tag = crypto.randomUUID().slice(0, 8);
    const email = `typed-${tag}-${RUN_ID}@example.com`;
    // Someone else's thread (linked to their contact) where this email was
    // typed as the handoff address.
    const [someone] = await db
      .insert(contact)
      .values({ workspaceId: orgA, name: "Someone" })
      .returning();
    const linked = await seedConversation(orgA, agentA, {
      contactId: someone!.id,
      escalatedTo: email,
    });
    const listed = await json<Preview>(
      call(ownerA, privacy(orgA, "preview"), {
        lookup: { type: "email", value: email },
      }),
      200,
    );
    expect(listed.candidates).toEqual([]);
    const refused = await json<{ code: string }>(
      call(ownerA, privacy(orgA, "export"), {
        lookup: { type: "email", value: email },
        select: { contactIds: [], conversationIds: [linked.id], leadIds: [] },
      }),
      400,
    );
    expect(refused.code).toBe("privacy.selection_invalid");
  });

  it("a stored number with an extension never matches a longer number", async () => {
    const tag = String(Math.floor(Math.random() * 1e6)).padStart(6, "0");
    const base = `05${tag}67`;
    await db.insert(lead).values({
      workspaceId: orgA,
      agentId: agentA,
      visitorId: `ext-${tag}`,
      phone: `${base} ext 89`,
    });
    // The number plus the extension digits is another person's number.
    const listed = await json<Preview>(
      call(ownerA, privacy(orgA, "preview"), {
        lookup: { type: "phone", value: `${base}89` },
      }),
      200,
    );
    expect(listed.candidates).toEqual([]);
    // A typed extension is not a phone lookup at all.
    await json(
      call(ownerA, privacy(orgA, "preview"), {
        lookup: { type: "phone", value: `${base} ext 89` },
      }),
      422,
    );
    expect(phoneDigitCandidates(`${base} ext 89`)).toEqual([]);
  });

  it("a pick outside the identifier's candidates is refused", async () => {
    const s = await seedSubject("bad-pick");
    const other = await seedConversation(orgA, agentA);
    for (const action of ["preview", "export"]) {
      const res = await json<{ code: string }>(
        call(ownerA, privacy(orgA, action), {
          lookup: { type: "email", value: s.email },
          select: { contactIds: [], conversationIds: [other.id], leadIds: [] },
        }),
        400,
      );
      expect(res.code).toBe("privacy.selection_invalid");
    }
  });
});

describe("export cursor", () => {
  async function firstPage(s: Subject) {
    const lookup = { type: "contactId" as const, value: s.contactId };
    const page = await exportSubject(
      { workspaceId: orgA, userId: ownerA.id },
      lookup,
      { budgetBytes: 300 },
    );
    expect(page!.next).not.toBeNull();
    return { lookup, cursor: page!.next! };
  }

  it("is refused when edited, replayed by another user or workspace, or for another lookup", async () => {
    const s = await seedSubject("cursor-bind");
    const { lookup, cursor } = await firstPage(s);
    // The owner continues fine through the route.
    await json(
      call(ownerA, privacy(orgA, "export"), { lookup, continueFrom: cursor }),
      200,
    );
    // Opaque: nothing readable (no staff id, no row anchors).
    const raw = Buffer.from(cursor, "base64url").toString("latin1");
    expect(raw).not.toContain(ownerA.id);
    expect(raw).not.toContain(orgA);
    expect(raw).not.toContain(s.contactId);
    // Edited: one flipped byte fails authentication.
    const bytes = Buffer.from(cursor, "base64url");
    bytes.writeUInt8(bytes.readUInt8(bytes.length - 1) ^ 1, bytes.length - 1);
    const invalid = [
      call(ownerA, privacy(orgA, "export"), {
        lookup,
        continueFrom: bytes.toString("base64url"),
      }),
      // Another admin of the same workspace.
      call(adminA, privacy(orgA, "export"), { lookup, continueFrom: cursor }),
      // Another workspace's owner, on their own workspace.
      call(ownerB, privacy(orgB, "export"), { lookup, continueFrom: cursor }),
      // Another lookup type.
      call(ownerA, privacy(orgA, "export"), {
        lookup: { type: "email", value: s.email },
        select: { contactIds: [s.contactId], conversationIds: [], leadIds: [] },
        continueFrom: cursor,
      }),
    ];
    for (const res of invalid) {
      const body = await json<{ code: string }>(res, 400);
      expect(body.code).toBe("privacy.export_cursor_invalid");
    }
  });

  it("expires an hour after the first page; a continuation never extends it", async () => {
    const s = await seedSubject("cursor-expiry");
    const { lookup, cursor } = await firstPage(s);
    const actorA = { workspaceId: orgA, userId: ownerA.id };
    const start = Date.now();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      // 50 minutes in, a replay of the first cursor still works and mints a
      // successor; 61 minutes in, that successor is expired too.
      vi.setSystemTime(start + 50 * 60_000);
      const later = await exportSubject(actorA, lookup, {
        budgetBytes: 300,
        continueFrom: cursor,
      });
      expect(later!.next).not.toBeNull();
      vi.setSystemTime(start + EXPORT_CURSOR_TTL_MS + 1_000);
      for (const token of [cursor, later!.next!]) {
        const body = await json<{ code: string }>(
          call(ownerA, privacy(orgA, "export"), {
            lookup,
            continueFrom: token,
          }),
          400,
        );
        expect(body.code).toBe("privacy.export_cursor_expired");
      }
    } finally {
      vi.useRealTimers();
    }
    expect(EXPORT_CURSOR_TTL_MS).toBe(60 * 60_000);
  });

  it("is refused once the picked records or their rows changed", async () => {
    const s = await seedSubject("cursor-changed");
    const actorA = { workspaceId: orgA, userId: ownerA.id };
    const { lookup, cursor } = await firstPage(s);
    // A column the export leaves out (a delivery receipt's provider id)
    // does not invalidate it.
    await db
      .update(message)
      .set({ providerMessageId: `wamid-${crypto.randomUUID()}` })
      .where(
        and(
          eq(message.conversationId, s.conversationIds[0]!),
          eq(message.senderType, "visitor"),
        ),
      );
    await expect(
      exportSubject(actorA, lookup, { budgetBytes: 300, continueFrom: cursor }),
    ).resolves.toMatchObject({ counts: FULL_COUNTS });
    // A new message in an existing conversation (scope ids unchanged).
    const late = await seedMessage(s.conversationIds[0]!, "late message");
    const before = (await exportEvents(orgA)).length;
    await expect(
      exportSubject(actorA, lookup, {
        budgetBytes: 300,
        continueFrom: cursor,
      }),
    ).rejects.toMatchObject({ code: "privacy.export_changed" });
    // A refused page is not audited as an export.
    expect(await exportEvents(orgA)).toHaveLength(before);
    await db.delete(message).where(eq(message.id, late.id));
    // Same row set again, but an edit to an already delivered row.
    const second = await firstPage(s);
    await db
      .update(lead)
      .set({ name: "edited after the first page" })
      .where(eq(lead.id, s.leadIds[0]!));
    await expect(
      exportSubject(actorA, lookup, {
        budgetBytes: 300,
        continueFrom: second.cursor,
      }),
    ).rejects.toMatchObject({ code: "privacy.export_changed" });
    // A different pick of the same identifier never continues this export.
    const emailLookup = { type: "email" as const, value: s.email };
    const listed = await json<Preview>(
      call(ownerA, privacy(orgA, "preview"), { lookup: emailLookup }),
      200,
    );
    const all = pickAll(listed.candidates);
    const page = await exportSubject(actorA, emailLookup, {
      budgetBytes: 300,
      select: all,
    });
    await expect(
      exportSubject(actorA, emailLookup, {
        budgetBytes: 300,
        select: { ...all, leadIds: [] },
        continueFrom: page!.next!,
      }),
    ).rejects.toMatchObject({ code: "privacy.export_changed" });
  });
});

describe("tenant isolation", () => {
  it("workspace B cannot preview or export A's subject, even with A's ids", async () => {
    const s = await seedSubject("isolation");
    // B holds a lead with the same email.
    const [bLead] = await db
      .insert(lead)
      .values({
        workspaceId: orgB,
        agentId: agentB,
        visitorId: "b-visitor",
        email: s.email.toLowerCase(),
      })
      .returning();
    for (const lookup of [
      { type: "contactId", value: s.contactId },
      { type: "conversationId", value: s.conversationIds[0]! },
    ]) {
      const preview = await json<Preview>(
        call(ownerB, privacy(orgB, "preview"), { lookup }),
        200,
      );
      expect(preview.found).toBe(false);
      await json(call(ownerB, privacy(orgB, "export"), { lookup }), 404);
    }
    // By email, B sees only its own lead.
    const listed = await json<Preview>(
      call(ownerB, privacy(orgB, "preview"), {
        lookup: { type: "email", value: s.email },
      }),
      200,
    );
    expect(listed.candidates.map((c) => c.id)).toEqual([bLead!.id]);
    // A's pick ids in B's request are refused.
    await json(
      call(ownerB, privacy(orgB, "export"), {
        lookup: { type: "email", value: s.email },
        select: { contactIds: [s.contactId], conversationIds: [], leadIds: [] },
      }),
      400,
    );
  });

  it("rows of B linking into A's conversation never cross into either export", async () => {
    const s = await seedSubject("cross-link");
    const aConversation = s.conversationIds[0]!;
    const aMessage = await seedMessage(aConversation, "A's message");
    const bConversation = await seedConversation(orgB, agentB);
    const bMessage = await seedMessage(bConversation.id, "B's own message");
    const bEmail = `b-cross-${RUN_ID}@example.com`;

    // On main these links are not tenant-qualified in the schema yet, so a
    // buggy writer can store them; every one is created here for real.
    const [bLead] = await db
      .insert(lead)
      .values({
        workspaceId: orgB,
        agentId: agentB,
        visitorId: "b-cross",
        name: "B lead",
        email: bEmail,
        conversationId: aConversation,
      })
      .returning();
    const bFeedbackId = crypto.randomUUID();
    await db.insert(messageFeedback).values({
      id: bFeedbackId,
      workspaceId: orgB,
      agentId: agentB,
      conversationId: aConversation,
      messageId: aMessage.id,
      rating: "up",
      comment: "B feedback",
    });
    await seedAttachment(orgB, agentB, aConversation);
    // An A row referencing B's message: exported, without B's id.
    const aFeedbackId = crypto.randomUUID();
    await db.insert(messageFeedback).values({
      id: aFeedbackId,
      workspaceId: orgA,
      agentId: agentA,
      conversationId: aConversation,
      messageId: bMessage.id,
      rating: "down",
    });
    const [bNote] = await db
      .insert(notification)
      .values({
        workspaceId: orgB,
        type: "escalation",
        title: "B note",
        resourceRef: aConversation,
      })
      .returning();
    // An A attachment whose key names B: its key never leaves the server.
    await seedAttachment(orgA, agentA, aConversation, orgB);
    const bAttachments = await db
      .select({ id: messageAttachment.id })
      .from(messageAttachment)
      .where(
        and(
          eq(messageAttachment.workspaceId, orgB),
          eq(messageAttachment.conversationId, aConversation),
        ),
      );
    expect(bAttachments).toHaveLength(1);

    // A exports the thread: none of B's rows are in it.
    const aFile = await json<ExportFile>(
      call(ownerA, privacy(orgA, "export"), {
        lookup: { type: "conversationId", value: aConversation },
      }),
      200,
    );
    const aIds = idsOf(aFile);
    expect(aIds.has(bLead!.id)).toBe(false);
    expect(aIds.has(bFeedbackId)).toBe(false);
    expect(aIds.has(bNote!.id)).toBe(false);
    expect(aFile.data.feedback!.every((f) => f.comment !== "B feedback")).toBe(
      true,
    );
    for (const row of bAttachments) expect(aIds.has(row.id)).toBe(false);
    expect(JSON.stringify(aFile)).not.toContain(bMessage.id);
    expect(JSON.stringify(aFile)).not.toContain(bConversation.id);
    expect(
      aFile.data.feedback!.find((f) => f.id === aFeedbackId),
    ).toMatchObject({ messageId: null });
    expect(JSON.stringify(aFile)).not.toContain(`workspaces/${orgB}`);
    expect(aFile.counts).toMatchObject({
      attachments: aFile.data.attachments!.length,
      feedback: aFile.data.feedback!.length,
      leads: aFile.data.leads!.length,
    });

    // B exports its lead: no conversation, message or row of A comes along,
    // and A's thread is not even offered.
    const lookup = { type: "email", value: bEmail };
    const listed = await json<Preview>(
      call(ownerB, privacy(orgB, "preview"), { lookup }),
      200,
    );
    expect(listed.candidates.map((c) => c.id)).toEqual([bLead!.id]);
    const bFile = await json<ExportFile>(
      call(ownerB, privacy(orgB, "export"), {
        lookup,
        select: { contactIds: [], conversationIds: [], leadIds: [bLead!.id] },
      }),
      200,
    );
    const bIds = idsOf(bFile);
    expect(bIds.has(aConversation)).toBe(false);
    expect(bIds.has(aMessage.id)).toBe(false);
    for (const id of s.conversationIds) expect(bIds.has(id)).toBe(false);
    // Not even as a reference: the lead's link into A is exported as null.
    expect(JSON.stringify(bFile)).not.toContain(aConversation);
    expect(bFile.data.leads![0]!.conversationId).toBeNull();
    expect(bFile.data.messages).toEqual([]);
    expect(bFile.data.conversations).toEqual([]);
    expect(bFile.data.feedback).toEqual([]);
    expect(bFile.data.attachments).toEqual([]);
    expect(bFile.counts).toMatchObject({
      leads: 1,
      conversations: 0,
      messages: 0,
      feedback: 0,
      attachments: 0,
    });
    // B's own feedback / attachment rows on A's thread are not B's
    // subject's either: B's thread lookup never reaches them.
    const bThread = await json<ExportFile>(
      call(ownerB, privacy(orgB, "export"), {
        lookup: { type: "conversationId", value: bConversation.id },
      }),
      200,
    );
    expect(idsOf(bThread).has(bFeedbackId)).toBe(false);
    expect(bThread.data.messages!.map((m) => m.content)).toEqual([
      "B's own message",
    ]);
  });
});
