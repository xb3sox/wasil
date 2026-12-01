/**
 * Issue #76 slice 1: PDPL data-subject export and erase. Routes go through
 * `appRouter` with real sessions; storage deletes go through the real
 * presigned-DELETE helper with `fetch` stubbed at the HTTP boundary.
 */
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { auth } from "@workspace/auth/server";
import { and, eq, inArray, sql } from "@workspace/db";
import {
  agent,
  agentTool,
  appointmentRequest,
  auditEvent,
  channelConnection,
  chatwootMapping,
  contact,
  conversation,
  dataSource,
  lead,
  message,
  messageAttachment,
  messageFeedback,
  notification,
  organization,
  storageDeletion,
  toolInvocation,
  unresolvedInquiry,
  user,
  whatsappOptOut,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { appRouter } from "../index";
import { verifyWorkspaceAuditChain } from "../modules/audit/service";
import { uploadConversationAttachment } from "../modules/chat/attachments";
import { processStorageDeletions } from "../modules/privacy/storage-deletion";
import {
  eraseSubject,
  exportSubject,
  ERASE_CONFIRM_TTL_MS,
  EXPORT_CURSOR_TTL_MS,
  idsWithinBudget,
  isWorkspaceObjectKey,
  phoneDigitCandidates,
  SUBJECT_EXPORT_MAX_MESSAGES,
} from "../modules/privacy/subject";

const storage = vi.hoisted(() => ({
  deleted: [] as string[],
  failDeletes: false,
  versioned: false,
}));

vi.mock("@workspace/storage/server", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@workspace/storage/server")>();
  return {
    ...actual,
    getDeleteUrl: async ({ path }: { path: string }) => ({
      url: `https://storage.test/${path}`,
    }),
    getSignedUrl: async ({ path }: { path: string }) => ({
      url: `https://storage.test/${path}?signed=1`,
    }),
  };
});

const realFetch = globalThis.fetch;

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
  const email = `i76-${label}-${RUN_ID}@example.com`;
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

/** The Postgres error code behind a (possibly wrapped) query error. */
function pgCode(error: unknown): string {
  for (let e: unknown = error; e instanceof Error; e = e.cause) {
    if ("code" in e && typeof e.code === "string") return e.code;
  }
  return "unknown";
}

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

interface EraseExpectation {
  candidates: Candidate[];
  selection: Selection | null;
  counts: Record<string, number> | null;
  confirmToken: string;
  select?: Selection;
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

/**
 * What the owner sees in the preview and confirms (a refused preview gives
 * an unusable token). An email / phone lookup picks `select`, or every
 * candidate.
 */
async function previewExpectation(
  actor: Actor,
  orgId: string,
  lookup: { type: string; value: string },
  select?: Selection,
): Promise<EraseExpectation> {
  const res = await call(actor, privacy(orgId, "preview"), { lookup, select });
  if (res.status !== 200) {
    return {
      candidates: [],
      selection: null,
      counts: null,
      confirmToken: "refused",
    };
  }
  const body = (await res.json()) as EraseExpectation;
  if (body.selection === null) {
    return previewExpectation(actor, orgId, lookup, pickAll(body.candidates));
  }
  return { ...body, select };
}

/** The erase route, confirming the current preview unless told otherwise. */
async function erase(
  actor: Actor,
  orgId: string,
  body: {
    lookup: { type: string; value: string };
    confirmation?: string;
    expected?: EraseExpectation;
  },
) {
  const expected =
    body.expected ?? (await previewExpectation(actor, orgId, body.lookup));
  return call(actor, privacy(orgId, "erase"), {
    lookup: body.lookup,
    select: expected.select,
    confirmation: body.confirmation,
    confirmToken: expected.confirmToken,
  });
}

let ownerA: Actor;
let adminA: Actor;
let memberA: Actor;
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
  appointmentId: string;
  attachmentPaths: string[];
  notificationIds: string[];
  inquiryId: string;
  toolInvocationId: string;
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

/** An agent reply, a second later (a refusal or an answer). */
async function seedReply(conversationId: string, isRefusal: boolean) {
  await db.insert(message).values({
    conversationId,
    senderType: "agent",
    content: isRefusal ? "Sorry, I don't know." : "Here is the answer.",
    isRefusal,
    createdAt: new Date(Date.now() + 1_000),
  });
}

async function seedAttachment(conversationId: string) {
  const id = crypto.randomUUID();
  const storagePath = `workspaces/${orgA}/conversations/${conversationId}/attachments/${id}.png`;
  await db.insert(messageAttachment).values({
    id,
    workspaceId: orgA,
    agentId: agentA,
    conversationId,
    filename: "id-card.png",
    mimeType: "image/png",
    sizeBytes: 10,
    sha256: "0".repeat(64),
    storagePath,
  });
  return storagePath;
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
  await seedMessage(unlinked.id, `My number is ${local}`);
  await seedMessage(whatsapp.id, "Hello from WhatsApp");
  await db.insert(messageFeedback).values({
    workspaceId: orgA,
    agentId: agentA,
    conversationId: linked.id,
    messageId: m1.id,
    rating: "down",
    comment: "not helpful",
  });
  const attachmentPaths = [
    await seedAttachment(linked.id),
    await seedAttachment(unlinked.id),
  ];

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
  const [appt] = await db
    .insert(appointmentRequest)
    .values({
      workspaceId: orgA,
      agentId: agentA,
      conversationId: linked.id,
      contactId: c!.id,
      service: "cleaning",
      notes: `for ${name}`,
    })
    .returning();
  const notes = await db
    .insert(notification)
    .values([
      {
        workspaceId: orgA,
        type: "lead",
        title: `New lead: ${name}`,
        resourceRef: l2!.id,
      },
      {
        workspaceId: orgA,
        type: "escalation",
        title: "Handoff",
        resourceRef: unlinked.id,
      },
    ])
    .returning();
  await db.insert(whatsappOptOut).values({
    workspaceId: orgA,
    connectionId: connectionA,
    contactId: c!.id,
    optedOut: true,
    eventAt: new Date(),
    keyword: "STOP",
  });
  const [inquiry] = await db
    .insert(unresolvedInquiry)
    .values({
      workspaceId: orgA,
      agentId: agentA,
      normalizedQuestion: `q ${tag}`,
      sampleQuestion: `Can ${name} get a refund?`,
      lastConversationId: unlinked.id,
    })
    .returning();
  const [invocation] = await db
    .insert(toolInvocation)
    .values({
      workspaceId: orgA,
      agentId: agentA,
      toolId: toolA,
      conversationId: linked.id,
      status: "executed",
      riskLevel: "read",
      inputArgs: { phone },
    })
    .returning();

  return {
    email,
    phone,
    name,
    contactId: c!.id,
    conversationIds: [linked.id, unlinked.id, whatsapp.id],
    leadIds: [l1!.id, l2!.id],
    appointmentId: appt!.id,
    attachmentPaths,
    notificationIds: notes.map((n) => n.id),
    inquiryId: inquiry!.id,
    toolInvocationId: invocation!.id,
  };
}

async function remaining(s: Subject) {
  const [
    contacts,
    conversations,
    messages,
    attachments,
    feedback,
    leads,
    appointments,
    notifications,
    optOuts,
    inquiries,
    invocations,
  ] = await Promise.all([
    db.select().from(contact).where(eq(contact.id, s.contactId)),
    db
      .select()
      .from(conversation)
      .where(inArray(conversation.id, s.conversationIds)),
    db
      .select()
      .from(message)
      .where(inArray(message.conversationId, s.conversationIds)),
    db
      .select()
      .from(messageAttachment)
      .where(inArray(messageAttachment.conversationId, s.conversationIds)),
    db
      .select()
      .from(messageFeedback)
      .where(inArray(messageFeedback.conversationId, s.conversationIds)),
    db.select().from(lead).where(inArray(lead.id, s.leadIds)),
    db
      .select()
      .from(appointmentRequest)
      .where(eq(appointmentRequest.id, s.appointmentId)),
    db
      .select()
      .from(notification)
      .where(inArray(notification.id, s.notificationIds)),
    db
      .select()
      .from(whatsappOptOut)
      .where(eq(whatsappOptOut.contactId, s.contactId)),
    db
      .select()
      .from(unresolvedInquiry)
      .where(eq(unresolvedInquiry.id, s.inquiryId)),
    db
      .select()
      .from(toolInvocation)
      .where(eq(toolInvocation.id, s.toolInvocationId)),
  ]);
  return {
    contacts: contacts.length,
    conversations: conversations.length,
    messages: messages.length,
    attachments: attachments.length,
    feedback: feedback.length,
    leads: leads.length,
    appointments: appointments.length,
    notifications: notifications.length,
    optOuts: optOuts.length,
    inquiries: inquiries.length,
    invocations: invocations.length,
  };
}

const FULL = {
  contacts: 1,
  conversations: 3,
  messages: 3,
  attachments: 2,
  feedback: 1,
  leads: 2,
  appointments: 1,
  notifications: 2,
  optOuts: 1,
  inquiries: 1,
  invocations: 1,
};
const GONE = Object.fromEntries(Object.keys(FULL).map((k) => [k, 0]));

async function privacyEvents(workspaceId: string) {
  return db
    .select()
    .from(auditEvent)
    .where(
      and(
        eq(auditEvent.workspaceId, workspaceId),
        inArray(auditEvent.action, [
          "privacy.subject_exported",
          "privacy.subject_erased",
        ]),
      ),
    )
    .orderBy(auditEvent.sequenceNumber);
}

/** The serialized event must not carry any of the subject's identifiers. */
function expectNoPii(event: typeof auditEvent.$inferSelect, s: Subject) {
  // Request metadata stays out too (a user agent is caller-controlled).
  expect(event.ipAddress).toBeNull();
  expect(event.userAgent).toBeNull();
  const serialized = JSON.stringify(event).toLowerCase();
  for (const value of [
    s.email.toLowerCase(),
    s.phone,
    s.phone.slice(1),
    s.name.toLowerCase(),
    s.contactId,
  ]) {
    expect(serialized).not.toContain(value.toLowerCase());
  }
}

beforeAll(async () => {
  [ownerA, adminA, memberA, ownerB] = await Promise.all([
    signIn("owner-a"),
    signIn("admin-a"),
    signIn("member-a"),
    signIn("owner-b"),
  ]);
  orgA = await createOrg(ownerA, `i76-a-${RUN_ID}`);
  orgB = await createOrg(ownerB, `i76-b-${RUN_ID}`);
  await auth.api.addMember({
    body: { userId: adminA.id, organizationId: orgA, role: "admin" },
  });
  await auth.api.addMember({
    body: { userId: memberA.id, organizationId: orgA, role: "member" },
  });
  const [a] = await db
    .insert(agent)
    .values({ workspaceId: orgA, name: "A", slug: `i76-a-${RUN_ID}` })
    .returning();
  agentA = a!.id;
  const [b] = await db
    .insert(agent)
    .values({ workspaceId: orgB, name: "B", slug: `i76-b-${RUN_ID}` })
    .returning();
  agentB = b!.id;
  const [conn] = await db
    .insert(channelConnection)
    .values({
      workspaceId: orgA,
      agentId: agentA,
      phoneNumberId: `i76-pn-${RUN_ID}`,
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

beforeEach(() => {
  storage.deleted = [];
  storage.failDeletes = false;
  storage.versioned = false;
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input instanceof Request ? input.url : input));
      if (url.hostname !== "storage.test") return realFetch(input, init);
      if (storage.failDeletes) return new Response(null, { status: 503 });
      if (storage.versioned) {
        return new Response(null, {
          status: 204,
          headers: { "x-amz-delete-marker": "true" },
        });
      }
      storage.deleted.push(decodeURIComponent(url.pathname.slice(1)));
      return new Response(null, { status: 204 });
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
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
});

describe("very large subjects", () => {
  it("resolves, previews and erases past the bind-parameter limit", async () => {
    const [c] = await db
      .insert(contact)
      .values({ workspaceId: orgA, name: "Large" })
      .returning();
    const n = 33_000;
    await db.execute(sql`
      INSERT INTO conversation (id, workspace_id, agent_id, visitor_id, contact_id, channel, updated_at)
      SELECT 'big-' || ${RUN_ID} || '-' || g, ${orgA}, ${agentA}, 'v-big-' || g, ${c!.id}, 'whatsapp', now()
      FROM generate_series(1, ${n}) AS g
    `);
    await db.execute(sql`
      INSERT INTO lead (id, workspace_id, agent_id, visitor_id, name, conversation_id, updated_at)
      SELECT 'big-lead-' || ${RUN_ID} || '-' || g, ${orgA}, ${agentA}, 'v-big-' || g, 'L', 'big-' || ${RUN_ID} || '-' || g, now()
      FROM generate_series(1, ${n}) AS g
    `);
    // More attachments than one queueing INSERT can bind.
    const files = 1_500;
    await db.execute(sql`
      INSERT INTO message_attachment (id, workspace_id, agent_id, conversation_id, filename, mime_type, size_bytes, sha256, storage_path)
      SELECT 'big-att-' || ${RUN_ID} || '-' || g, ${orgA}, ${agentA}, 'big-' || ${RUN_ID} || '-' || g, 'f.png', 'image/png', 1, repeat('0', 64),
             'workspaces/' || ${orgA} || '/big/' || ${RUN_ID} || '-' || g || '.png'
      FROM generate_series(1, ${files}) AS g
    `);
    const lookup = { type: "contactId", value: c!.id };
    const expected = await previewExpectation(ownerA, orgA, lookup);
    expect(expected.counts).toMatchObject({ conversations: n, leads: n });
    const erased = await json<{
      counts: Record<string, number>;
      filesPending: number;
    }>(erase(ownerA, orgA, { lookup, confirmation: c!.id, expected }), 200);
    expect(erased.counts).toMatchObject({
      conversations: n,
      leads: n,
      attachments: files,
    });
    expect(erased.filesPending).toBe(0);
    expect(storage.deleted).toHaveLength(files);
    const [left] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(conversation)
      .where(eq(conversation.contactId, c!.id));
    expect(left!.n).toBe(0);
  }, 180_000);
});

describe("stored phones in Arabic-Indic digits", () => {
  it("are found by the same number typed in either digit set", async () => {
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
      const { candidates } = await json<{ candidates: Candidate[] }>(
        call(ownerA, privacy(orgA, "preview"), {
          lookup: { type: "phone", value },
        }),
        200,
      );
      expect({ value, leads: candidates.length }).toEqual({ value, leads: 1 });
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
  it("only owners and admins of the workspace reach the routes", async () => {
    const body = { lookup: { type: "email", value: "x@example.com" } };
    await json(call(null, privacy(orgA, "preview"), body), 401);
    await json(call(memberA, privacy(orgA, "preview"), body), 403);
    await json(call(memberA, privacy(orgA, "export"), body), 403);
    await json(
      erase(memberA, orgA, {
        ...body,
        confirmation: "x@example.com",
      }),
      403,
    );
    // Workspace B's owner cannot use A's routes.
    await json(call(ownerB, privacy(orgA, "export"), body), 403);
    await json(
      erase(ownerB, orgA, {
        ...body,
        confirmation: "x@example.com",
      }),
      403,
    );
    const ok = await json<{ found: boolean }>(
      call(adminA, privacy(orgA, "preview"), body),
      200,
    );
    expect(ok.found).toBe(false);
  });
});

describe("export", () => {
  it("exports everything held about the subject as one JSON with an attachment manifest, audited without PII", async () => {
    const s = await seedSubject("export");
    const preview = await previewExpectation(adminA, orgA, {
      type: "email",
      value: s.email,
    });
    // By email: the contact, the lead with that email and the thread whose
    // handoff email it is are the candidates; picking all of them covers
    // everything the contact owns.
    expect(preview.candidates.map((c) => c.kind).sort(byText)).toEqual([
      "contact",
      "conversation",
      "lead",
    ]);

    const res = await call(adminA, privacy(orgA, "export"), {
      lookup: { type: "email", value: s.email },
      select: preview.select,
    });
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="subject-export-[\w-]+\.json"$/,
    );
    expect(res.headers.get("cache-control")).toBe("no-store");
    const file = await json<{
      format: string;
      receiptId: string;
      counts: Record<string, number>;
      next: unknown;
      data: Record<string, Record<string, unknown>[]>;
    }>(res, 200);
    expect(file.format).toBe("wasil-subject-export-v1");
    expect(file.next).toBeNull();
    expect(file.counts).toMatchObject({
      contacts: 1,
      conversations: 3,
      messages: 3,
      attachments: 2,
      leads: 2,
      appointments: 1,
      feedback: 1,
      whatsappOptOuts: 1,
      notifications: 2,
      toolInvocations: 1,
      unresolvedInquiries: 1,
    });
    expect(preview.counts).toEqual(file.counts);
    expect(file.data.contacts![0]).toMatchObject({
      email: s.email.toLowerCase(),
    });
    expect(
      file.data.conversations!.map((c) => String(c.id)).sort(byText),
    ).toEqual([...s.conversationIds].sort(byText));
    expect(
      file.data.conversations!.find((c) => c.id === s.conversationIds[0]),
    ).toMatchObject({ csatRating: "up" });
    expect(file.data.leads!.map((l) => String(l.id)).sort(byText)).toEqual(
      [...s.leadIds].sort(byText),
    );
    expect(file.data.attachments).toHaveLength(2);
    for (const attachment of file.data.attachments!) {
      expect(attachment).not.toHaveProperty("storagePath");
      expect(String(attachment.downloadUrl)).toMatch(
        /^https:\/\/storage\.test\/.+\?signed=1$/,
      );
    }
    expect(file.data.unresolvedInquiries![0]).toMatchObject({
      sampleQuestion: `Can ${s.name} get a refund?`,
    });
    // The handoff email and its unsubscribe state are the subject's data.
    expect(file.data.conversations!.map((row) => row.escalatedTo)).toContain(
      `${s.email.toLowerCase()}:unsubscribed`,
    );

    const events = await privacyEvents(orgA);
    const exported = events.find((e) => e.resourceId === file.receiptId);
    expect(exported).toMatchObject({
      action: "privacy.subject_exported",
      resourceType: "data_subject",
      actorId: adminA.id,
      diff: { lookupType: "email", counts: file.counts },
    });
    expectNoPii(exported!, s);
    // Export never changes the data.
    expect(await remaining(s)).toEqual(FULL);
  });

  it("continues past the message cap page by page until complete, each page audited", async () => {
    const s = await seedSubject("paged");
    const conv = s.conversationIds[0]!;
    await db.execute(sql`
      INSERT INTO message (id, conversation_id, sender_type, content, created_at)
      SELECT 'pg-' || ${RUN_ID} || '-' || g, ${conv}, 'visitor', 'm' || g,
             now() + make_interval(secs => g / 1000.0)
      FROM generate_series(1, ${SUBJECT_EXPORT_MAX_MESSAGES}) AS g
    `);
    const lookup = { type: "contactId", value: s.contactId };
    const before = (await privacyEvents(orgA)).length;
    const seen = new Set<string>();
    let body: Record<string, unknown> = { lookup };
    let pages = 0;
    let firstCursor = "";
    for (;;) {
      const page = await json<{
        counts: { messages: number };
        next: string | null;
        data: Record<string, { id: string }[]>;
      }>(call(ownerA, privacy(orgA, "export"), body), 200);
      pages += 1;
      for (const row of page.data.messages ?? []) seen.add(row.id);
      if (pages > 1) expect(page.data.contacts).toEqual([]);
      if (!page.next) {
        expect(seen.size).toBe(page.counts.messages);
        break;
      }
      expect(pages).toBeLessThan(5);
      firstCursor ||= page.next;
      body = { lookup, continueFrom: page.next };
    }
    expect(pages).toBe(2);
    expect(seen.size).toBe(SUBJECT_EXPORT_MAX_MESSAGES + 3);
    const events = (await privacyEvents(orgA)).slice(before);
    expect(events.map((e) => e.diff)).toMatchObject([
      { continued: false, complete: false },
      { continued: true, complete: true },
    ]);
    // The cursor is signed: an edited one (e.g. "every section done") is
    // refused.
    const [payload] = firstCursor.split(".");
    const forged = JSON.parse(
      Buffer.from(payload!, "base64url").toString("utf8"),
    ) as Record<string, unknown>;
    forged.after = {};
    const forgedBody = Buffer.from(JSON.stringify(forged)).toString(
      "base64url",
    );
    await json(
      call(ownerA, privacy(orgA, "export"), {
        lookup,
        continueFrom: `${forgedBody}.${firstCursor.split(".")[1]}`,
      }),
      400,
    );
  }, 60_000);

  it("a tiny page budget still delivers every row of every section exactly once", async () => {
    const s = await seedSubject("tiny-pages");
    const actorA = { workspaceId: orgA, userId: ownerA.id };
    const lookup = { type: "contactId" as const, value: s.contactId };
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
      counts = page!.counts as unknown as Record<string, number>;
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
    for (const [section, n] of Object.entries(counts)) {
      expect({ section, n: seen[section]?.size ?? 0 }).toEqual({ section, n });
    }
  });

  it("refuses a continuation once the subject's records changed", async () => {
    const s = await seedSubject("cursor-scope");
    const actorA = { workspaceId: orgA, userId: ownerA.id };
    const lookup = { type: "contactId" as const, value: s.contactId };
    const first = await exportSubject(actorA, lookup, { budgetBytes: 300 });
    expect(first!.next).not.toBeNull();
    // A new message in an existing conversation (scope ids unchanged).
    const late = await seedMessage(s.conversationIds[0]!, "late message");
    await expect(
      exportSubject(actorA, lookup, {
        budgetBytes: 300,
        continueFrom: first!.next!,
      }),
    ).rejects.toMatchObject({ code: "privacy.export_changed" });
    await db.delete(message).where(eq(message.id, late.id));
    // Same row set again, but an edit to an already delivered row.
    const second = await exportSubject(actorA, lookup, { budgetBytes: 300 });
    await db
      .update(lead)
      .set({ notes: "edited after the first page" })
      .where(eq(lead.id, s.leadIds[0]!));
    await expect(
      exportSubject(actorA, lookup, {
        budgetBytes: 300,
        continueFrom: second!.next!,
      }),
    ).rejects.toMatchObject({ code: "privacy.export_changed" });
    // A cursor from another lookup type never applies.
    await expect(
      exportSubject(
        actorA,
        { type: "email", value: s.email },
        { budgetBytes: 300, continueFrom: first!.next! },
      ),
    ).rejects.toMatchObject({ code: "privacy.export_cursor_invalid" });
    // Erased between pages: the continuation is refused, not "not found".
    const third = await exportSubject(actorA, lookup, { budgetBytes: 300 });
    await eraseSubject(actorA, lookup);
    await expect(
      exportSubject(actorA, lookup, {
        budgetBytes: 300,
        continueFrom: third!.next!,
      }),
    ).rejects.toMatchObject({ code: "privacy.export_changed" });
  });

  it("finds a contactless conversation by the handoff email it holds", async () => {
    const tag = crypto.randomUUID().slice(0, 8);
    const email = `Handoff-${tag}-${RUN_ID}@Example.com`;
    const conv = await seedConversation(orgA, agentA, {
      // Stored as the visitor typed it (mixed case).
      escalatedTo: `${email}:unsubscribed`,
    });
    await seedMessage(conv.id, "please email me");
    const lookup = { type: "email", value: email };
    const { counts } = await previewExpectation(ownerA, orgA, lookup);
    expect(counts).toMatchObject({ conversations: 1, messages: 1 });
    await json(erase(ownerA, orgA, { lookup, confirmation: email }), 200);
    expect(
      await db.select().from(conversation).where(eq(conversation.id, conv.id)),
    ).toEqual([]);
  });

  it("a contact id covers what the contact owns; a conversation id only that thread", async () => {
    const s = await seedSubject("lookups");
    const byContact = await previewExpectation(ownerA, orgA, {
      type: "contactId",
      value: s.contactId,
    });
    expect(byContact.counts).toMatchObject({
      contacts: 1,
      conversations: 3,
      leads: 2,
    });
    // By phone, picking the candidates (contact + local-format lead) covers
    // the same records.
    const byPhone = await previewExpectation(ownerA, orgA, {
      type: "phone",
      value: s.phone,
    });
    expect(byPhone.counts).toMatchObject({
      contacts: 1,
      conversations: 3,
      leads: 2,
    });
    // A conversation id never reaches up to its contact or sibling threads
    // by itself; the contact is offered as a candidate to pick.
    const threadLookup = {
      type: "conversationId",
      value: s.conversationIds[0]!,
    };
    const byThread = await previewExpectation(ownerA, orgA, threadLookup);
    expect(byThread.counts).toMatchObject({
      contacts: 0,
      conversations: 1,
      leads: 1,
    });
    expect(byThread.candidates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "contact",
          id: s.contactId,
          matchedBy: "conversationContact",
        }),
      ]),
    );
    const withContact = await previewExpectation(
      ownerA,
      orgA,
      threadLookup,
      pickAll(byThread.candidates),
    );
    expect(withContact.counts).toMatchObject({
      contacts: 1,
      conversations: 3,
      leads: 2,
    });
  });

  it("returns 404 for an unknown subject and writes no audit event", async () => {
    const before = (await privacyEvents(orgA)).length;
    await json(
      call(ownerA, privacy(orgA, "export"), {
        lookup: { type: "email", value: `nobody-${RUN_ID}@example.com` },
      }),
      404,
    );
    expect(await privacyEvents(orgA)).toHaveLength(before);
  });

  it("a playground thread never expands to the staff member's other threads", async () => {
    const p1 = await seedConversation(orgA, agentA, {
      channel: "playground",
      visitorId: ownerA.id,
    });
    const p2 = await seedConversation(orgA, agentA, {
      channel: "playground",
      visitorId: ownerA.id,
    });
    const { counts } = await json<{ counts: Record<string, number> }>(
      call(ownerA, privacy(orgA, "preview"), {
        lookup: { type: "conversationId", value: p1.id },
      }),
      200,
    );
    expect(counts.conversations).toBe(1);
    await json(
      erase(ownerA, orgA, {
        lookup: { type: "conversationId", value: p1.id },
        confirmation: p1.id,
      }),
      200,
    );
    const left = await db
      .select({ id: conversation.id })
      .from(conversation)
      .where(inArray(conversation.id, [p1.id, p2.id]));
    expect(left.map((r) => r.id)).toEqual([p2.id]);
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
    const theirThread = await seedConversation(orgA, agentA);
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
    const byId = await previewExpectation(ownerA, orgA, {
      type: "contactId",
      value: mine!.id,
    });
    expect(byId.counts).toMatchObject({
      contacts: 1,
      conversations: 1,
      leads: 0,
    });

    // By phone: both are candidates, nothing is erased without a pick.
    const lookup = { type: "phone", value: local };
    const listed = await json<{ candidates: Candidate[]; selection: null }>(
      call(ownerA, privacy(orgA, "preview"), { lookup }),
      200,
    );
    expect(listed.selection).toBeNull();
    expect(listed.candidates.map((c) => c.id).sort(byText)).toEqual(
      [mine!.id, theirs!.id, theirThread.id].sort(byText),
    );
    await json(call(ownerA, privacy(orgA, "export"), { lookup }), 400);
    // Picking the contact erases only that person.
    const select = { contactIds: [mine!.id], conversationIds: [], leadIds: [] };
    const expected = await previewExpectation(ownerA, orgA, lookup, select);
    await json(
      erase(ownerA, orgA, { lookup, confirmation: local, expected }),
      200,
    );
    expect(
      await db
        .select()
        .from(conversation)
        .where(eq(conversation.id, myThread.id)),
    ).toEqual([]);
    expect(
      await db.select().from(lead).where(eq(lead.id, theirs!.id)),
    ).toHaveLength(1);
    expect(
      await db
        .select()
        .from(conversation)
        .where(eq(conversation.id, theirThread.id)),
    ).toHaveLength(1);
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
    await json(
      erase(ownerA, orgA, {
        lookup: { type: "contactId", value: mine!.id },
        confirmation: mine!.id,
      }),
      200,
    );
    expect(
      await db
        .select()
        .from(conversation)
        .where(eq(conversation.id, theirs.id)),
    ).toHaveLength(1);
    // By email, the mailbox's thread is a separate candidate.
    const listed = await json<{ candidates: Candidate[] }>(
      call(ownerA, privacy(orgA, "preview"), {
        lookup: { type: "email", value: email },
      }),
      200,
    );
    expect(listed.candidates).toEqual([
      expect.objectContaining({
        kind: "conversation",
        id: theirs.id,
        matchedBy: "handoffEmail",
      }),
    ]);
  });

  it("a pick outside the identifier's candidates is refused", async () => {
    const s = await seedSubject("bad-pick");
    const other = await seedConversation(orgA, agentA);
    const res = await json<{ code: string }>(
      call(ownerA, privacy(orgA, "preview"), {
        lookup: { type: "email", value: s.email },
        select: { contactIds: [], conversationIds: [other.id], leadIds: [] },
      }),
      400,
    );
    expect(res.code).toBe("privacy.selection_invalid");
  });
});

describe("export failures", () => {
  it("fails without an audit event when attachment links cannot be signed", async () => {
    const s = await seedSubject("sign-fail");
    const before = (await privacyEvents(orgA)).length;
    await expect(
      exportSubject(
        { workspaceId: orgA, userId: ownerA.id },
        { type: "contactId", value: s.contactId },
        {
          signUrl: async () => {
            throw new Error("signer down");
          },
        },
      ),
    ).rejects.toMatchObject({ status: 502 });
    expect(await privacyEvents(orgA)).toHaveLength(before);
  });
});

describe("tenant isolation", () => {
  it("the database refuses any link from a B row into A's conversation, contact or message", async () => {
    const s = await seedSubject("cross-fk");
    const aConversation = s.conversationIds[0]!;
    // Fresh A rows, so unique indexes (one feedback per message, one opt-out
    // per contact and number) never fire before the FK check.
    const aMessage = await seedMessage(aConversation, "A's message");
    const [aContact] = await db
      .insert(contact)
      .values({ workspaceId: orgA, name: "A bystander" })
      .returning();
    const bConversation = await seedConversation(orgB, agentB);
    const bMessage = await seedMessage(bConversation.id, "B's own message");
    const [bTool] = await db
      .insert(agentTool)
      .values({
        workspaceId: orgB,
        agentId: agentB,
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
    const bAttachment = {
      workspaceId: orgB,
      agentId: agentB,
      filename: "x.png",
      mimeType: "image/png",
      sizeBytes: 1,
      sha256: "0".repeat(64),
      storagePath: `workspaces/${orgB}/x.png`,
    };

    const attempts: Record<string, () => Promise<unknown>> = {
      "lead.conversation_id": () =>
        db.insert(lead).values({
          workspaceId: orgB,
          agentId: agentB,
          visitorId: "b-cross",
          name: "B lead",
          conversationId: aConversation,
        }),
      "tool_invocation.conversation_id": () =>
        db.insert(toolInvocation).values({
          workspaceId: orgB,
          agentId: agentB,
          toolId: bTool!.id,
          conversationId: aConversation,
          status: "executed",
          riskLevel: "read",
          inputArgs: {},
        }),
      "unresolved_inquiry.last_conversation_id": () =>
        db.insert(unresolvedInquiry).values({
          workspaceId: orgB,
          agentId: agentB,
          normalizedQuestion: `cross ${RUN_ID}`,
          sampleQuestion: "cross",
          lastConversationId: aConversation,
        }),
      "message_attachment.conversation_id": () =>
        db
          .insert(messageAttachment)
          .values({ ...bAttachment, conversationId: aConversation }),
      "message_attachment.message_id": () =>
        db.insert(messageAttachment).values({
          ...bAttachment,
          conversationId: bConversation.id,
          messageId: aMessage.id,
        }),
      "message_feedback.conversation_id": () =>
        db.insert(messageFeedback).values({
          workspaceId: orgB,
          agentId: agentB,
          conversationId: aConversation,
          messageId: aMessage.id,
          rating: "up",
        }),
      "message_feedback.message_id": () =>
        db.insert(messageFeedback).values({
          workspaceId: orgB,
          agentId: agentB,
          conversationId: bConversation.id,
          messageId: aMessage.id,
          rating: "up",
        }),
      "chatwoot_mapping.conversation_id": () =>
        db.insert(chatwootMapping).values({
          workspaceId: orgB,
          conversationId: aConversation,
          chatwootAccountId: "1",
          chatwootInboxId: "1",
          chatwootConversationId: "1",
        }),
      "whatsapp_opt_out.contact_id": () =>
        db.insert(whatsappOptOut).values({
          workspaceId: orgB,
          connectionId: connectionA,
          contactId: aContact!.id,
          eventAt: new Date(),
        }),
      "appointment_request.source_message_id": () =>
        db.insert(appointmentRequest).values({
          workspaceId: orgB,
          agentId: agentB,
          conversationId: bConversation.id,
          sourceMessageId: aMessage.id,
        }),
    };
    const accepted: string[] = [];
    for (const [name, attempt] of Object.entries(attempts)) {
      const code = await attempt().then(
        () => "accepted",
        (error: unknown) => pgCode(error),
      );
      if (code !== "23503") accepted.push(`${name}: ${code}`);
    }
    expect(accepted).toEqual([]);
    // Not too strict: B's own message in B's conversation still links.
    await db.insert(messageFeedback).values({
      workspaceId: orgB,
      agentId: agentB,
      conversationId: bConversation.id,
      messageId: bMessage.id,
      rating: "up",
    });
    // Nothing of A's was touched (plus the one message added above).
    expect(await remaining(s)).toEqual({ ...FULL, messages: 4 });
  });

  it("every link into a conversation, contact or message is tenant-qualified in the schema", async () => {
    // Structural guard for the whole class: a new single-column FK from a
    // workspace-scoped table into one of these tables fails here.
    const rows = await db.execute<{
      tbl: string;
      target: string;
      cols: string[];
    }>(sql`
      SELECT c.conrelid::regclass::text AS tbl,
             c.confrelid::regclass::text AS target,
             array(
               SELECT a.attname::text FROM unnest(c.conkey) AS k(n)
               JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.n
             ) AS cols
      FROM pg_constraint c
      WHERE c.contype = 'f'
        AND c.confrelid IN ('conversation'::regclass, 'contact'::regclass, 'message'::regclass)
        AND EXISTS (
          SELECT 1 FROM pg_attribute w
          WHERE w.attrelid = c.conrelid AND w.attname = 'workspace_id' AND NOT w.attisdropped
        )
    `);
    const fks = [...rows];
    const unqualified: string[] = [];
    for (const fk of fks) {
      const [col] = fk.cols;
      if (fk.cols.length !== 1 || !col) continue;
      const qualifier =
        fk.target === "message" ? "conversation_id" : "workspace_id";
      const covered = fks.some(
        (other) =>
          other.tbl === fk.tbl &&
          other.target === fk.target &&
          other.cols.length === 2 &&
          other.cols.includes(col) &&
          other.cols.includes(qualifier),
      );
      const name = `${fk.tbl}.${col}`;
      if (!covered) unqualified.push(name);
    }
    expect(unqualified).toEqual([]);
    expect(fks.length).toBeGreaterThan(10);
  });

  it("workspace B cannot export or erase A's subject, even with A's ids", async () => {
    const s = await seedSubject("isolation");
    // B holds a lead with the same email: A's erase must not touch it.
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
      await json(call(ownerB, privacy(orgB, "export"), { lookup }), 404);
      const erased = await json<{ counts: Record<string, number> }>(
        erase(ownerB, orgB, {
          lookup,
          confirmation: lookup.value,
        }),
        200,
      );
      expect(Object.values(erased.counts).every((n) => n === 0)).toBe(true);
    }
    expect(await remaining(s)).toEqual(FULL);
    expect(storage.deleted).toEqual([]);

    // A erases its subject; B's same-email lead survives.
    await json(
      erase(ownerA, orgA, {
        lookup: { type: "email", value: s.email },
        confirmation: s.email,
      }),
      200,
    );
    expect(await remaining(s)).toEqual(GONE);
    const [stillThere] = await db
      .select()
      .from(lead)
      .where(eq(lead.id, bLead!.id));
    expect(stillThere).toBeDefined();
  });
});

describe("erase", () => {
  it("refuses without the exact confirmation and deletes nothing", async () => {
    const s = await seedSubject("confirm");
    const lookup = { type: "email", value: s.email };
    await json(call(ownerA, privacy(orgA, "erase"), { lookup }), 422);
    // No `confirmToken` (the confirmed preview): refused by validation.
    await json(
      call(ownerA, privacy(orgA, "erase"), { lookup, confirmation: s.email }),
      422,
    );
    await json(erase(ownerA, orgA, { lookup, confirmation: "yes" }), 400);
    expect(await remaining(s)).toEqual(FULL);
    expect(storage.deleted).toEqual([]);
  });

  it("hard-deletes every store and the stored files, keeps bystanders and the audit chain, and is idempotent", async () => {
    const s = await seedSubject("erase");
    const bystander = await seedConversation(orgA, agentA, {
      visitorId: `bystander-${RUN_ID}`,
    });
    await seedMessage(bystander.id, "unrelated");
    const [bystanderLead] = await db
      .insert(lead)
      .values({
        workspaceId: orgA,
        agentId: agentA,
        conversationId: bystander.id,
        visitorId: `bystander-${RUN_ID}`,
        email: `bystander-${RUN_ID}@example.com`,
      })
      .returning();
    const auditBefore = await db
      .select()
      .from(auditEvent)
      .where(eq(auditEvent.workspaceId, orgA))
      .orderBy(auditEvent.sequenceNumber);

    const result = await json<{
      receiptId: string;
      counts: Record<string, number>;
    }>(
      erase(ownerA, orgA, {
        lookup: { type: "phone", value: s.phone },
        confirmation: ` ${s.phone} `,
      }),
      200,
    );
    expect(result.counts).toMatchObject({
      contacts: 1,
      conversations: 3,
      messages: 3,
      attachments: 2,
      leads: 2,
      appointments: 1,
      feedback: 1,
      whatsappOptOuts: 1,
      notifications: 2,
      toolInvocations: 1,
      unresolvedInquiries: 1,
    });
    expect(await remaining(s)).toEqual(GONE);
    expect([...storage.deleted].sort(byText)).toEqual(
      [...s.attachmentPaths].sort(byText),
    );

    const [b] = await db
      .select()
      .from(conversation)
      .where(eq(conversation.id, bystander.id));
    expect(b).toBeDefined();
    const [bl] = await db
      .select()
      .from(lead)
      .where(eq(lead.id, bystanderLead!.id));
    expect(bl).toBeDefined();

    // Earlier audit rows are untouched; one new event, chain still valid.
    const auditAfter = await db
      .select()
      .from(auditEvent)
      .where(eq(auditEvent.workspaceId, orgA))
      .orderBy(auditEvent.sequenceNumber);
    expect(auditAfter.slice(0, auditBefore.length)).toEqual(auditBefore);
    const erased = auditAfter.find(
      (e) =>
        e.resourceId === result.receiptId &&
        e.action === "privacy.subject_erased",
    );
    expect(erased).toMatchObject({
      action: "privacy.subject_erased",
      resourceType: "data_subject",
      actorId: ownerA.id,
      diff: { lookupType: "phone", counts: result.counts },
    });
    expectNoPii(erased!, s);
    expect((await verifyWorkspaceAuditChain(orgA)).valid).toBe(true);

    // Second erase: same end state, zero counts, still audited.
    storage.deleted = [];
    const again = await json<{
      receiptId: string;
      counts: Record<string, number>;
    }>(
      erase(ownerA, orgA, {
        lookup: { type: "phone", value: s.phone },
        confirmation: s.phone,
      }),
      200,
    );
    expect(Object.values(again.counts).every((n) => n === 0)).toBe(true);
    expect(storage.deleted).toEqual([]);
    const events = await privacyEvents(orgA);
    expect(events.at(-1)).toMatchObject({
      action: "privacy.subject_erased",
      resourceId: again.receiptId,
    });
  });

  it("replaying a committed erase returns its result; a forged token is refused", async () => {
    const s = await seedSubject("replay");
    const lookup = { type: "contactId", value: s.contactId };
    const expected = await previewExpectation(ownerA, orgA, lookup);
    const body = { lookup, confirmation: s.contactId, expected };
    const first = await json<{ receiptId: string; counts: object }>(
      erase(ownerA, orgA, body),
      200,
    );
    expect(await remaining(s)).toEqual(GONE);
    // The response was lost; the client sends the same request again.
    const again = await json<{ receiptId: string; counts: object }>(
      erase(ownerA, orgA, body),
      200,
    );
    expect(again).toMatchObject({
      receiptId: first.receiptId,
      counts: first.counts,
    });
    const [payload, mac] = expected.confirmToken.split(".");
    await json(
      erase(ownerA, orgA, {
        ...body,
        expected: { ...expected, confirmToken: `${payload}x.${mac}` },
      }),
      400,
    );
    // B cannot use A's token.
    await json(erase(ownerB, orgB, body), 400);
    // Nor can A use it for another identifier (it is bound to the lookup).
    const other = await seedSubject("replay-other");
    await json(
      erase(ownerA, orgA, {
        lookup: { type: "contactId", value: other.contactId },
        confirmation: other.contactId,
        expected,
      }),
      400,
    );
    expect(await remaining(other)).toEqual(FULL);
  });

  it("a confirmation is bound to the previewing user and expires", async () => {
    const s = await seedSubject("token-bind");
    const lookup = { type: "contactId", value: s.contactId };
    const expected = await previewExpectation(ownerA, orgA, lookup);
    // Another admin of the same workspace cannot use the owner's token.
    await json(
      erase(adminA, orgA, { lookup, confirmation: s.contactId, expected }),
      400,
    );
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + ERASE_CONFIRM_TTL_MS + 1_000);
      const res = await json<{ code: string }>(
        erase(ownerA, orgA, { lookup, confirmation: s.contactId, expected }),
        400,
      );
      expect(res.code).toBe("privacy.confirm_token_expired");
    } finally {
      vi.useRealTimers();
    }
    expect(await remaining(s)).toEqual(FULL);
  });

  it("an export cursor is bound to its user and expires", async () => {
    const s = await seedSubject("cursor-bind");
    const lookup = { type: "contactId" as const, value: s.contactId };
    const first = await exportSubject(
      { workspaceId: orgA, userId: ownerA.id },
      lookup,
      { budgetBytes: 300 },
    );
    await expect(
      exportSubject({ workspaceId: orgA, userId: adminA.id }, lookup, {
        budgetBytes: 300,
        continueFrom: first!.next!,
      }),
    ).rejects.toMatchObject({ code: "privacy.export_cursor_invalid" });
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + EXPORT_CURSOR_TTL_MS + 1_000);
      await expect(
        exportSubject({ workspaceId: orgA, userId: ownerA.id }, lookup, {
          budgetBytes: 300,
          continueFrom: first!.next!,
        }),
      ).rejects.toMatchObject({ code: "privacy.export_cursor_expired" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("removes only this person's occurrence of a shared unresolved question", async () => {
    const s = await seedSubject("inquiry-shared");
    const [inquiry] = await db
      .select()
      .from(unresolvedInquiry)
      .where(eq(unresolvedInquiry.id, s.inquiryId));
    // Someone else (another thread of the same agent) asked it too and got
    // a refusal; a third visitor asked it and got an answer (not counted).
    const other = await seedConversation(orgA, agentA);
    await seedMessage(
      other.id,
      `  ${inquiry!.normalizedQuestion.toUpperCase()} `,
    );
    await seedReply(other.id, true);
    const answered = await seedConversation(orgA, agentA);
    await seedMessage(answered.id, inquiry!.normalizedQuestion);
    await seedReply(answered.id, false);
    await db
      .update(unresolvedInquiry)
      .set({ occurrenceCount: 3 })
      .where(eq(unresolvedInquiry.id, s.inquiryId));
    await json(
      erase(ownerA, orgA, {
        lookup: { type: "contactId", value: s.contactId },
        confirmation: s.contactId,
      }),
      200,
    );
    const [kept] = await db
      .select()
      .from(unresolvedInquiry)
      .where(eq(unresolvedInquiry.id, s.inquiryId));
    expect(kept).toMatchObject({
      occurrenceCount: 2,
      lastConversationId: other.id,
      sampleQuestion: inquiry!.normalizedQuestion.toUpperCase(),
    });
    expect(kept!.sampleQuestion).not.toContain(s.name);
  });

  it("leaves an unresolved question alone when someone else is its latest asker", async () => {
    const s = await seedSubject("inquiry-other");
    const [inquiry] = await db
      .select()
      .from(unresolvedInquiry)
      .where(eq(unresolvedInquiry.id, s.inquiryId));
    // This person asked the same words (and got an answer); another
    // visitor's refusals are what the item records.
    await seedMessage(s.conversationIds[0]!, inquiry!.normalizedQuestion);
    const bob = await seedConversation(orgA, agentA);
    await seedMessage(bob.id, inquiry!.normalizedQuestion);
    await db
      .update(unresolvedInquiry)
      .set({ occurrenceCount: 2, lastConversationId: bob.id })
      .where(eq(unresolvedInquiry.id, s.inquiryId));
    await json(
      erase(ownerA, orgA, {
        lookup: { type: "contactId", value: s.contactId },
        confirmation: s.contactId,
      }),
      200,
    );
    const [kept] = await db
      .select()
      .from(unresolvedInquiry)
      .where(eq(unresolvedInquiry.id, s.inquiryId));
    expect(kept).toMatchObject({
      occurrenceCount: 2,
      lastConversationId: bob.id,
    });
  });

  it("deletes an unresolved question when the only other askers were answered", async () => {
    const s = await seedSubject("inquiry-answered");
    const [inquiry] = await db
      .select()
      .from(unresolvedInquiry)
      .where(eq(unresolvedInquiry.id, s.inquiryId));
    const answered = await seedConversation(orgA, agentA);
    await seedMessage(answered.id, inquiry!.normalizedQuestion);
    await seedReply(answered.id, false);
    await json(
      erase(ownerA, orgA, {
        lookup: { type: "contactId", value: s.contactId },
        confirmation: s.contactId,
      }),
      200,
    );
    expect(
      await db
        .select()
        .from(unresolvedInquiry)
        .where(eq(unresolvedInquiry.id, s.inquiryId)),
    ).toEqual([]);
  });

  it("deletes an unresolved question only this person asked, however often", async () => {
    const s = await seedSubject("inquiry-own");
    await db
      .update(unresolvedInquiry)
      .set({ occurrenceCount: 2 })
      .where(eq(unresolvedInquiry.id, s.inquiryId));
    await json(
      erase(ownerA, orgA, {
        lookup: { type: "contactId", value: s.contactId },
        confirmation: s.contactId,
      }),
      200,
    );
    expect(
      await db
        .select()
        .from(unresolvedInquiry)
        .where(eq(unresolvedInquiry.id, s.inquiryId)),
    ).toEqual([]);
  });

  it("refuses when the records the pick owns changed since the preview", async () => {
    const s = await seedSubject("scope-grew");
    const lookup = { type: "contactId", value: s.contactId };
    const expected = await previewExpectation(ownerA, orgA, lookup);
    const late = await seedConversation(orgA, agentA, {
      contactId: s.contactId,
    });
    const res = await json<{ code: string }>(
      erase(ownerA, orgA, { lookup, confirmation: s.contactId, expected }),
      409,
    );
    expect(res.code).toBe("privacy.scope_changed");
    expect(await remaining(s)).toEqual(FULL);
    expect(
      await db.select().from(conversation).where(eq(conversation.id, late.id)),
    ).toHaveLength(1);
  });

  it("lists a matched lead's contact as a candidate (never adds it unasked)", async () => {
    const tag = String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
    const local = `05${tag}`;
    // A widget visitor who left only a phone: the number is on the lead,
    // the contact holds their name.
    const [owner] = await db
      .insert(contact)
      .values({ workspaceId: orgA, name: "Phone-only visitor" })
      .returning();
    const [l] = await db
      .insert(lead)
      .values({
        workspaceId: orgA,
        agentId: agentA,
        visitorId: `v-${tag}`,
        phone: local,
        contactId: owner!.id,
      })
      .returning();
    const listed = await json<{ candidates: Candidate[] }>(
      call(ownerA, privacy(orgA, "preview"), {
        lookup: { type: "phone", value: local },
      }),
      200,
    );
    expect(listed.candidates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "lead", id: l!.id }),
        expect.objectContaining({
          kind: "contact",
          id: owner!.id,
          matchedBy: "leadContact",
        }),
      ]),
    );
  });
  it("two concurrent erases with one confirmation commit once and return the same receipt", async () => {
    const s = await seedSubject("concurrent");
    const lookup = { type: "contactId" as const, value: s.contactId };
    const { confirmToken } = await previewExpectation(ownerA, orgA, lookup);
    const actorA = { workspaceId: orgA, userId: ownerA.id };
    const [one, two] = await Promise.all([
      eraseSubject(actorA, lookup, { confirmToken }),
      eraseSubject(actorA, lookup, { confirmToken }),
    ]);
    expect(two.receiptId).toBe(one.receiptId);
    expect(two.counts).toEqual(one.counts);
    expect(await remaining(s)).toEqual(GONE);
    const erased = (await privacyEvents(orgA)).filter(
      (e) =>
        e.action === "privacy.subject_erased" && e.resourceId === one.receiptId,
    );
    expect(erased).toHaveLength(1);
  });

  it("refuses, before deleting anything, records other than the confirmed pick", async () => {
    const s = await seedSubject("scope-changed");
    const lookup = { type: "email", value: s.email };
    const listed = await previewExpectation(ownerA, orgA, lookup);
    const contactOnly = {
      contactIds: listed.select!.contactIds,
      conversationIds: [],
      leadIds: [],
    };
    const expected = await previewExpectation(
      ownerA,
      orgA,
      lookup,
      contactOnly,
    );
    const before = (await privacyEvents(orgA)).length;
    // The token confirmed the contact only; the request picks more.
    const res = await json<{ code: string }>(
      erase(ownerA, orgA, {
        lookup,
        confirmation: s.email,
        expected: { ...expected, select: listed.select },
      }),
      409,
    );
    expect(res.code).toBe("privacy.scope_changed");
    expect(await remaining(s)).toEqual(FULL);
    expect(storage.deleted).toEqual([]);
    expect(await privacyEvents(orgA)).toHaveLength(before);
  });
  it("binds the confirmation to the picked records: a swapped identifier is refused", async () => {
    const tag = crypto.randomUUID().slice(0, 8);
    const email = `swap-${tag}-${RUN_ID}@example.com`;
    const seedVisitor = async () => {
      const conv = await seedConversation(orgA, agentA);
      const [row] = await db
        .insert(lead)
        .values({
          workspaceId: orgA,
          agentId: agentA,
          visitorId: conv.visitorId,
          email,
          conversationId: conv.id,
        })
        .returning();
      return { conv, lead: row! };
    };
    const first = await seedVisitor();
    const lookup = { type: "email", value: email };
    const expected = await previewExpectation(ownerA, orgA, lookup);
    expect(expected.selection!.leadIds).toEqual([first.lead.id]);
    // Staff correct the first lead; a different visitor uses the address.
    await db
      .update(lead)
      .set({ email: `fixed-${tag}@example.com` })
      .where(eq(lead.id, first.lead.id));
    const second = await seedVisitor();
    // The confirmed lead no longer holds the email: the pick is refused.
    await json(
      erase(ownerA, orgA, { lookup, confirmation: email, expected }),
      400,
    );
    expect(
      await db.select().from(lead).where(eq(lead.id, second.lead.id)),
    ).toHaveLength(1);
  });

  it("reports, and keeps, a knowledge source staff wrote from the subject's question", async () => {
    const s = await seedSubject("knowledge");
    const [source] = await db
      .insert(dataSource)
      .values({
        workspaceId: orgA,
        agentId: agentA,
        type: "qa",
        name: "Refunds",
        contentHash: `h-${RUN_ID}-${crypto.randomUUID()}`,
      })
      .returning();
    await db
      .update(unresolvedInquiry)
      .set({ status: "resolved", resolvedSourceId: source!.id })
      .where(eq(unresolvedInquiry.id, s.inquiryId));
    const file = await json<{
      data: Record<string, Record<string, unknown>[]>;
    }>(
      call(ownerA, privacy(orgA, "export"), {
        lookup: { type: "contactId", value: s.contactId },
      }),
      200,
    );
    expect(file.data.unresolvedInquiries![0]).toMatchObject({
      resolvedSourceId: source!.id,
    });
    const result = await json<{ knowledgeSourcesToReview: string[] }>(
      erase(ownerA, orgA, {
        lookup: { type: "contactId", value: s.contactId },
        confirmation: s.contactId,
      }),
      200,
    );
    expect(result.knowledgeSourcesToReview).toEqual([source!.id]);
    expect(
      await db.select().from(dataSource).where(eq(dataSource.id, source!.id)),
    ).toHaveLength(1);
  });

  it("rows go first; files storage refuses stay queued and the worker sweep deletes them", async () => {
    const s = await seedSubject("storage-fail");
    storage.failDeletes = true;
    const result = await json<{ receiptId: string; filesPending: number }>(
      erase(ownerA, orgA, {
        lookup: { type: "contactId", value: s.contactId },
        confirmation: s.contactId,
      }),
      200,
    );
    expect(await remaining(s)).toEqual(GONE);
    expect(result.filesPending).toBe(2);
    const queued = await db
      .select()
      .from(storageDeletion)
      .where(eq(storageDeletion.receiptId, result.receiptId));
    expect(queued.map((row) => row.storagePath).sort(byText)).toEqual(
      [...s.attachmentPaths].sort(byText),
    );
    expect(queued.every((row) => row.attempts === 1 && row.lastError)).toBe(
      true,
    );
    // Storage is back; the worker's pass (forced due) deletes them.
    storage.failDeletes = false;
    await db
      .update(storageDeletion)
      .set({ nextAttemptAt: new Date(0) })
      .where(eq(storageDeletion.receiptId, result.receiptId));
    await processStorageDeletions({ workspaceId: orgA });
    expect([...storage.deleted].sort(byText)).toEqual(
      [...s.attachmentPaths].sort(byText),
    );
    expect(
      await db
        .select()
        .from(storageDeletion)
        .where(eq(storageDeletion.receiptId, result.receiptId)),
    ).toEqual([]);
  });
  it("a versioned bucket keeps the files queued (a delete marker is not a deletion)", async () => {
    const s = await seedSubject("versioned");
    storage.versioned = true;
    const result = await json<{ receiptId: string; filesPending: number }>(
      erase(ownerA, orgA, {
        lookup: { type: "contactId", value: s.contactId },
        confirmation: s.contactId,
      }),
      200,
    );
    expect(await remaining(s)).toEqual(GONE);
    expect(result.filesPending).toBe(2);
    const queued = await db
      .select()
      .from(storageDeletion)
      .where(eq(storageDeletion.receiptId, result.receiptId));
    expect(queued.every((row) => row.lastError?.includes("versions"))).toBe(
      true,
    );
  });
  it("an attachment key outside its workspace can never be stored, signed or deleted", async () => {
    const s = await seedSubject("prefix");
    const code = await db
      .insert(messageAttachment)
      .values({
        workspaceId: orgA,
        agentId: agentA,
        conversationId: s.conversationIds[0]!,
        filename: "odd.png",
        mimeType: "image/png",
        sizeBytes: 1,
        sha256: "0".repeat(64),
        storagePath: `workspaces/${orgB}/conversations/x/attachments/odd.png`,
      })
      .then(
        () => "accepted",
        (error: unknown) => pgCode(error),
      );
    expect(code).toBe("23514");
    expect(isWorkspaceObjectKey(orgA, `workspaces/${orgA}/a.png`)).toBe(true);
    expect(isWorkspaceObjectKey(orgA, `workspaces/${orgB}/a.png`)).toBe(false);
    expect(isWorkspaceObjectKey(orgA, `workspaces/${orgA}x/a.png`)).toBe(false);
  });

  it("an upload whose storage answer was lost removes the object again", async () => {
    const s = await seedSubject("upload-timeout");
    const removed: string[] = [];
    await expect(
      uploadConversationAttachment(
        {
          workspaceId: orgA,
          agentId: agentA,
          conversationId: s.conversationIds[0]!,
          conversationStatus: "active",
          filename: "timeout.png",
          buffer: Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
            "base64",
          ),
          visionEnabled: false,
          actorType: "system",
        },
        {
          uploadToStorage: async () => {
            throw new Error("timeout");
          },
          deleteFromStorage: async (path) => {
            removed.push(path);
          },
        },
      ),
    ).rejects.toThrow("timeout");
    expect(removed).toHaveLength(1);
    expect(removed[0]).toContain(s.conversationIds[0]!);
  });

  it("an upload that stalled until the worker claimed its key stores nothing", async () => {
    const s = await seedSubject("upload-stalled");
    await expect(
      uploadConversationAttachment(
        {
          workspaceId: orgA,
          agentId: agentA,
          conversationId: s.conversationIds[0]!,
          conversationStatus: "active",
          filename: "stalled.png",
          buffer: Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
            "base64",
          ),
          visionEnabled: false,
          actorType: "system",
        },
        {
          uploadToStorage: async (path) => {
            // The grace period ran out: the worker claimed the key.
            await db
              .update(storageDeletion)
              .set({ attempts: 1 })
              .where(eq(storageDeletion.storagePath, path));
          },
          deleteFromStorage: async () => undefined,
        },
      ),
    ).rejects.toMatchObject({ code: "attachment.upload_expired" });
    expect(
      await db
        .select()
        .from(messageAttachment)
        .where(
          and(
            eq(messageAttachment.conversationId, s.conversationIds[0]!),
            eq(messageAttachment.filename, "stalled.png"),
          ),
        ),
    ).toEqual([]);
  });

  it("an upload whose commit was acknowledged late keeps its object", async () => {
    const s = await seedSubject("upload-ack");
    const removed: string[] = [];
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    // The row commits, then the acknowledgement is lost.
    const original = db.transaction.bind(db);
    const spy = vi
      .spyOn(db, "transaction")
      .mockImplementationOnce(async (...args) => {
        await original(...args);
        throw new Error("connection reset");
      });
    try {
      await expect(
        uploadConversationAttachment(
          {
            workspaceId: orgA,
            agentId: agentA,
            conversationId: s.conversationIds[0]!,
            conversationStatus: "active",
            filename: "acked.png",
            buffer: png,
            visionEnabled: false,
            actorType: "system",
          },
          {
            uploadToStorage: async () => undefined,
            deleteFromStorage: async (path) => {
              removed.push(path);
            },
          },
        ),
      ).rejects.toThrow("connection reset");
    } finally {
      spy.mockRestore();
    }
    expect(removed).toEqual([]);
    const rows = await db
      .select()
      .from(messageAttachment)
      .where(
        and(
          eq(messageAttachment.conversationId, s.conversationIds[0]!),
          eq(messageAttachment.filename, "acked.png"),
        ),
      );
    expect(rows).toHaveLength(1);
    // The stored row names the object: nothing is queued for deletion.
    expect(
      await db
        .select()
        .from(storageDeletion)
        .where(eq(storageDeletion.storagePath, rows[0]!.storagePath)),
    ).toEqual([]);
  });

  it("an upload whose row cannot be stored (conversation erased) deletes its object", async () => {
    const s = await seedSubject("upload-race");
    const conversationId = s.conversationIds[0]!;
    const uploaded: string[] = [];
    const removed: string[] = [];
    // 1x1 PNG.
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    await expect(
      uploadConversationAttachment(
        {
          workspaceId: orgA,
          agentId: agentA,
          conversationId,
          conversationStatus: "active",
          filename: "late.png",
          buffer: png,
          visionEnabled: false,
          actorType: "system",
        },
        {
          uploadToStorage: async (path) => {
            uploaded.push(path);
            // The erase commits while the object is being stored.
            await db
              .delete(conversation)
              .where(eq(conversation.id, conversationId));
          },
          deleteFromStorage: async (path) => {
            removed.push(path);
          },
        },
      ),
    ).rejects.toBeDefined();
    expect(uploaded).toHaveLength(1);
    expect(removed).toEqual(uploaded);
    // Also durable: the key stays queued (due later) in case that delete
    // had not reached storage.
    const pending = await db
      .select()
      .from(storageDeletion)
      .where(eq(storageDeletion.storagePath, uploaded[0]!));
    expect(pending).toHaveLength(1);
  });

  it("a committed erase whose acknowledgement is lost is answered by a retry with the same token", async () => {
    const s = await seedSubject("erase-ack");
    const lookup = { type: "contactId" as const, value: s.contactId };
    const actorA = { workspaceId: orgA, userId: ownerA.id };
    const { confirmToken } = await previewExpectation(ownerA, orgA, lookup);
    const before = (await privacyEvents(orgA)).length;
    const original = db.transaction.bind(db);
    let calls = 0;
    const spy = vi
      .spyOn(db, "transaction")
      .mockImplementation(async (...args) => {
        calls += 1;
        const result = await original(...args);
        // The erase transaction commits, then the connection drops before
        // the acknowledgement.
        if (calls === 1) throw new Error("connection reset");
        return result;
      });
    try {
      await expect(
        eraseSubject(actorA, lookup, { confirmToken }),
      ).rejects.toThrow("connection reset");
    } finally {
      spy.mockRestore();
    }
    expect(await remaining(s)).toEqual(GONE);
    const again = await eraseSubject(actorA, lookup, { confirmToken });
    const events = (await privacyEvents(orgA)).slice(before);
    expect(events.map((e) => e.action)).toEqual(["privacy.subject_erased"]);
    expect(again).toMatchObject({
      receiptId: events[0]!.resourceId,
      replayed: true,
    });
  });

  it("binds the confirmation to ids exactly as typed", async () => {
    const s = await seedSubject("case");
    const lookup = { type: "contactId", value: s.contactId };
    const expected = await previewExpectation(ownerA, orgA, lookup);
    await json(
      erase(ownerA, orgA, {
        lookup: { type: "contactId", value: s.contactId.toUpperCase() },
        confirmation: s.contactId.toUpperCase(),
        expected,
      }),
      400,
    );
    expect(await remaining(s)).toEqual(FULL);
  });

  it("confirmations for two different unknown identifiers never share a result", async () => {
    const tag = crypto.randomUUID().slice(0, 8);
    const receipts: string[] = [];
    for (const value of [
      `none-1-${tag}@example.com`,
      `none-2-${tag}@example.com`,
    ]) {
      const res = await json<{ receiptId: string }>(
        erase(ownerA, orgA, {
          lookup: { type: "email", value },
          confirmation: value,
        }),
        200,
      );
      receipts.push(res.receiptId);
    }
    expect(receipts[0]).not.toBe(receipts[1]);
  });
});
