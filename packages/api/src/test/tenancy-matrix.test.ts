/**
 * Issue #49: per-router tenancy matrix. Every route mounted under
 * `/api/organizations/:id` is called as five actors against workspace A:
 * a signed-in non-member, the owner of another workspace, and A's member,
 * admin and owner. Outsiders must always be refused (403). Roles below the
 * route's minimum are refused (403); roles at or above it get past the
 * guard and receive the route's own answer (200, or 404/422 because the
 * matrix sends unknown child ids and empty bodies, so nothing is mutated).
 *
 * A route that is added without a row here fails the coverage check, so new
 * org-scoped routes must state their minimum role.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { auth } from "@workspace/auth/server";
import { eq, inArray } from "@workspace/db";
import { organization, user } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { appRouter } from "../index";
import { setWhatsAppSimulatorEnabledForTest } from "../modules/whatsapp/router";

const ORIGIN = "http://localhost:3000";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const ORG_PREFIX = "/api/organizations/:id";
const UNKNOWN_ID = "tenancy-matrix-unknown-id";

const ACTORS = [
  "nonMember",
  "otherOrgOwner",
  "member",
  "admin",
  "owner",
] as const;
const MEMBER_ROLES: readonly string[] = ["member", "admin", "owner"];

type Actor = (typeof ACTORS)[number];
type MinRole = "member" | "admin" | "owner";
type AllowedStatus = 200 | 404 | 422;

interface RouteCase {
  route: string;
  minRole: MinRole;
  allowed: AllowedStatus;
}

interface SignedInActor {
  id: string;
  cookie: string;
}

// [method + path below /api/organizations/:id, minimum role, status for allowed roles]
const ROUTES: Array<[string, MinRole, AllowedStatus]> = [
  ["GET ", "member", 200],
  ["POST /logo", "admin", 422],
  ["DELETE /logo", "admin", 422],
  ["GET /members", "member", 200],
  ["GET /invitations", "member", 200],
  ["GET /can-leave", "owner", 200],
  ["GET /abuse-controls", "admin", 200],
  ["PATCH /abuse-controls", "owner", 200],
  ["GET /audit", "admin", 200],
  ["GET /audit/verify", "admin", 200],
  ["GET /inbox/conversations", "member", 200],
  ["GET /inbox/counts", "member", 200],
  ["GET /inbox/conversations/:conversationId/export", "member", 404],
  ["GET /inbox/conversations/:conversationId", "member", 404],
  ["GET /inbox/conversations/:conversationId/messages", "member", 404],
  ["POST /inbox/conversations/:conversationId/messages", "member", 422],
  [
    "POST /inbox/conversations/:conversationId/messages/:messageId/retry",
    "member",
    404,
  ],
  [
    "POST /inbox/conversations/:conversationId/template-messages",
    "member",
    422,
  ],
  ["POST /inbox/conversations/:conversationId/notes", "member", 422],
  ["POST /inbox/conversations/:conversationId/read", "member", 422],
  ["POST /inbox/conversations/:conversationId/takeover", "member", 404],
  ["POST /inbox/conversations/:conversationId/resume-ai", "member", 404],
  ["POST /inbox/conversations/:conversationId/resolve", "member", 404],
  ["POST /inbox/conversations/:conversationId/reopen", "member", 404],
  ["POST /inbox/conversations/:conversationId/assign", "member", 422],
  ["PATCH /inbox/conversations/:conversationId", "member", 422],
  ["POST /inbox/conversations/:conversationId/labels", "member", 422],
  [
    "DELETE /inbox/conversations/:conversationId/labels/:labelId",
    "member",
    404,
  ],
  ["GET /inbox/labels", "member", 200],
  ["POST /inbox/labels", "admin", 422],
  ["PATCH /inbox/labels/:labelId", "admin", 422],
  ["DELETE /inbox/labels/:labelId", "admin", 404],
  ["GET /inbox/canned-responses", "member", 200],
  ["POST /inbox/canned-responses", "admin", 422],
  ["PATCH /inbox/canned-responses/:cannedResponseId", "admin", 422],
  ["DELETE /inbox/canned-responses/:cannedResponseId", "admin", 404],
  ["GET /inbox/notifications", "member", 200],
  ["POST /inbox/notifications/read", "member", 200],
  ["POST /inbox/notifications/:notificationId/read", "member", 404],
  ["GET /overview", "member", 200],
  ["GET /leads", "member", 200],
  ["GET /leads/:leadId", "member", 404],
  ["PATCH /leads/:leadId", "member", 422],
  ["GET /appointments", "member", 200],
  ["GET /appointments/:appointmentId", "member", 404],
  ["POST /appointments/:appointmentId/:action", "member", 404],
  ["GET /secrets", "owner", 200],
  ["POST /secrets", "owner", 422],
  ["PUT /secrets/:secretId", "owner", 422],
  ["DELETE /secrets/:secretId", "owner", 404],
  ["GET /whatsapp/connections", "admin", 200],
  ["POST /whatsapp/connections", "admin", 422],
  ["PATCH /whatsapp/connections/:connectionId", "admin", 422],
  ["GET /whatsapp/connections/:connectionId/templates", "member", 404],
  ["POST /whatsapp/connections/:connectionId/templates", "admin", 422],
  [
    "PATCH /whatsapp/connections/:connectionId/templates/:templateId",
    "admin",
    422,
  ],
  [
    "DELETE /whatsapp/connections/:connectionId/templates/:templateId",
    "admin",
    404,
  ],
  ["GET /whatsapp/stuck-sends", "admin", 200],
  ["POST /whatsapp/simulate", "admin", 422],
  ["GET /agents", "member", 200],
  ["POST /agents", "admin", 422],
  ["POST /agents/onboarding", "admin", 422],
  ["GET /agents/:agentId", "member", 404],
  ["PATCH /agents/:agentId", "admin", 404],
  ["POST /agents/:agentId/releases", "owner", 404],
  ["DELETE /agents/:agentId", "owner", 404],
  ["GET /agents/:agentId/domains", "member", 404],
  ["GET /agents/:agentId/widget-activity", "member", 404],
  ["POST /agents/:agentId/domains", "admin", 422],
  ["DELETE /agents/:agentId/domains/:domainId", "admin", 404],
  ["GET /agents/:agentId/inquiries", "member", 404],
  ["POST /agents/:agentId/inquiries/:inquiryId/resolve-qa", "admin", 422],
  ["GET /agents/:agentId/analytics", "member", 404],
  ["GET /agents/:agentId/sources", "member", 404],
  ["GET /agents/:agentId/sources/:sourceId", "member", 404],
  ["POST /agents/:agentId/sources/upload-url", "admin", 422],
  ["POST /agents/:agentId/sources/inline", "admin", 422],
  ["POST /agents/:agentId/sources/crawl", "admin", 422],
  ["POST /agents/:agentId/sources/migrate-embeddings", "admin", 422],
  ["POST /agents/:agentId/sources/:sourceId/enqueue", "admin", 404],
  ["PATCH /agents/:agentId/sources/:sourceId/schedule", "admin", 422],
  ["POST /agents/:agentId/sources/:sourceId/resync", "admin", 404],
  ["POST /agents/:agentId/sources/:sourceId/process", "admin", 404],
  ["DELETE /agents/:agentId/sources/:sourceId", "admin", 404],
  ["GET /agents/:agentId/chat/conversations", "member", 404],
  ["GET /agents/:agentId/chat/conversations/:conversationId", "member", 404],
  [
    "POST /agents/:agentId/chat/conversations/:conversationId/escalate",
    "member",
    404,
  ],
  ["POST /agents/:agentId/chat/stream", "member", 422],
  [
    "GET /agents/:agentId/chat/conversations/:conversationId/attachments",
    "member",
    404,
  ],
  [
    "POST /agents/:agentId/chat/conversations/:conversationId/attachments",
    "member",
    404,
  ],
  ["GET /agents/:agentId/chat/leads", "member", 404],
  ["GET /agents/:agentId/chat/feedback", "member", 404],
  [
    "POST /agents/:agentId/chat/conversations/:conversationId/messages/:messageId/feedback",
    "member",
    422,
  ],
  ["GET /agents/:agentId/tools", "member", 404],
  ["POST /agents/:agentId/tools", "owner", 422],
  ["GET /agents/:agentId/tools/invocations", "member", 404],
  [
    "POST /agents/:agentId/tools/invocations/:invocationId/approve",
    "owner",
    404,
  ],
  [
    "POST /agents/:agentId/tools/invocations/:invocationId/reject",
    "owner",
    404,
  ],
  ["PATCH /agents/:agentId/tools/:toolId", "owner", 404],
  ["DELETE /agents/:agentId/tools/:toolId", "owner", 404],
  ["POST /agents/:agentId/tools/:toolId/invoke", "member", 404],
];

const ROUTE_CASES: RouteCase[] = ROUTES.map(([route, minRole, allowed]) => ({
  route,
  minRole,
  allowed,
}));

const userIds: string[] = [];
const orgIds: string[] = [];
const actors = new Map<Actor, SignedInActor>();
let workspaceId = "";

describe("tenancy matrix: every org-scoped route x every actor", () => {
  beforeAll(async () => {
    for (const label of ACTORS) {
      actors.set(label, await signIn(label));
    }

    workspaceId = await createWorkspace("a", requireActor("owner").id);
    await createWorkspace("b", requireActor("otherOrgOwner").id);

    await auth.api.addMember({
      body: {
        userId: requireActor("admin").id,
        organizationId: workspaceId,
        role: "admin",
      },
    });
    await auth.api.addMember({
      body: {
        userId: requireActor("member").id,
        organizationId: workspaceId,
        role: "member",
      },
    });

    // The simulator route only exists when the simulator is on.
    setWhatsAppSimulatorEnabledForTest(true);
  }, 60_000);

  afterAll(async () => {
    setWhatsAppSimulatorEnabledForTest(null);
    if (orgIds.length > 0) {
      await db.delete(organization).where(inArray(organization.id, orgIds));
    }
    if (userIds.length > 0) {
      await db.delete(user).where(inArray(user.id, userIds));
    }
  }, 30_000);

  it("has a row for every route mounted under /api/organizations/:id", () => {
    const mounted = new Set(
      appRouter.routes
        .filter(
          (route) =>
            route.method !== "ALL" && route.path.startsWith(ORG_PREFIX),
        )
        .map(
          (route) => `${route.method} ${route.path.slice(ORG_PREFIX.length)}`,
        ),
    );
    const listed = new Set(ROUTE_CASES.map((entry) => entry.route));

    expect([...mounted].filter((route) => !listed.has(route))).toEqual([]);
    expect([...listed].filter((route) => !mounted.has(route))).toEqual([]);
  });

  it.each(ROUTE_CASES)(
    "$route (min $minRole)",
    async ({ route, minRole, allowed }) => {
      const statuses: Partial<Record<Actor, number>> = {};
      const expected: Partial<Record<Actor, number>> = {};

      for (const actor of ACTORS) {
        statuses[actor] = await callAs(actor, route);
        expected[actor] = isAllowed(actor, minRole) ? allowed : 403;
      }

      expect(statuses).toEqual(expected);
    },
    30_000,
  );
});

function isAllowed(actor: Actor, minRole: MinRole): boolean {
  const rank = MEMBER_ROLES.indexOf(actor);
  return rank !== -1 && rank >= MEMBER_ROLES.indexOf(minRole);
}

function requireActor(label: Actor): SignedInActor {
  const actor = actors.get(label);
  if (!actor) {
    throw new Error(`Actor ${label} is not signed in`);
  }
  return actor;
}

async function callAs(actor: Actor, route: string): Promise<number> {
  const [method = "GET", path = ""] = route.split(" ");
  const url = `${ORIGIN}${ORG_PREFIX}${path}`
    .replace(":id", workspaceId)
    .replace(":action", "confirm")
    .replace(/:[A-Za-z]+/g, UNKNOWN_ID);
  const hasBody = method !== "GET";
  const res = await appRouter.request(url, {
    method,
    headers: {
      cookie: requireActor(actor).cookie,
      origin: ORIGIN,
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    ...(hasBody ? { body: "{}" } : {}),
  });
  return res.status;
}

async function signIn(label: string): Promise<SignedInActor> {
  const email = `tenancy-matrix-${label.toLowerCase()}-${RUN_ID}@example.com`;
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
  if (!res.ok) {
    throw new Error(`Sign-in failed for ${label}: ${res.status}`);
  }
  const cookie = res.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .filter((entry) => !entry?.includes("session_data"))
    .join("; ");
  return { id: signUp.user.id, cookie };
}

async function createWorkspace(label: string, userId: string): Promise<string> {
  const created = await auth.api.createOrganization({
    body: {
      name: `Tenancy matrix ${label} ${RUN_ID}`,
      slug: `tenancy-matrix-${label}-${RUN_ID}`,
      userId,
    },
  });
  if (!created) {
    throw new Error(`Failed to create workspace ${label}`);
  }
  orgIds.push(created.id);
  return created.id;
}
