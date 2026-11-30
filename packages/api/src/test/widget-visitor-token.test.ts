/**
 * Issue #47: expiring visitor tokens keyed by an HKDF-derived key, bound to
 * workspace, agent and conversation, with refresh for an open widget.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as z from "zod";

import { auth } from "@workspace/auth/server";
import { eq, inArray } from "@workspace/db";
import {
  agent,
  allowedDomain,
  conversation,
  organization,
  user,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { appRouter } from "../index";
import { createVisitorToken } from "../modules/chat/service";
import {
  issueVisitorToken,
  VISITOR_TOKEN_TTL_SECONDS,
  verifyIssuedVisitorToken,
} from "../modules/widget/visitor-token";

const ORIGIN = "http://localhost:3000";
const SITE = "https://shop.vt-example.com";
const PASSWORD = "TestPassword123!";
const RUN_ID = crypto.randomUUID().slice(0, 8);
const DAY_MS = 24 * 60 * 60 * 1000;

const createdOrgIds: string[] = [];
const createdUserIds: string[] = [];

const scopeA = { workspaceId: "ws_a", agentId: "agt_1", conversationId: "c_1" };

describe("visitor token (unit)", () => {
  it("round-trips the visitor id and an expiry 30 days out", () => {
    const now = Date.UTC(2026, 0, 1);
    const token = issueVisitorToken(scopeA, "vis_abc:with.punct", now);
    expect(token.startsWith("v1.")).toBe(true);
    expect(verifyIssuedVisitorToken(scopeA, token, now)).toEqual({
      visitorId: "vis_abc:with.punct",
      exp: now / 1000 + VISITOR_TOKEN_TTL_SECONDS,
    });
    // The widget's ASCII visitor ids fit its 512-char storage limit.
    expect(issueVisitorToken(scopeA, "v".repeat(128), now).length).toBeLessThan(
      512,
    );
    // The longest id the routes accept still verifies.
    const wide = "界".repeat(128);
    expect(
      verifyIssuedVisitorToken(
        scopeA,
        issueVisitorToken(scopeA, wide, now),
        now,
      )?.visitorId,
    ).toBe(wide);
  });

  it("rejects an expired token", () => {
    const now = Date.UTC(2026, 0, 1);
    const token = issueVisitorToken(scopeA, "vis_1", now);
    expect(verifyIssuedVisitorToken(scopeA, token, now + 29 * DAY_MS)).not.toBe(
      null,
    );
    expect(verifyIssuedVisitorToken(scopeA, token, now + 30 * DAY_MS)).toBe(
      null,
    );
  });

  it("rejects tampered expiry, visitor id and signature", () => {
    const now = Date.UTC(2026, 0, 1);
    const token = issueVisitorToken(scopeA, "vis_1", now);
    const [version, exp, id, sig] = token.split(".") as [
      string,
      string,
      string,
      string,
    ];
    const otherId = Buffer.from("vis_2").toString("base64url");
    const flipped = `${sig.slice(0, -2)}${sig.at(-2) === "A" ? "B" : "A"}${sig.at(-1)}`;
    for (const forged of [
      `${version}.${Number(exp) + 86_400}.${id}.${sig}`,
      `${version}.0${exp}.${id}.${sig}`,
      `${version}.${exp}.${otherId}.${sig}`,
      `${version}.${exp}.${id}.${flipped}`,
      `v2.${exp}.${id}.${sig}`,
      `${token}.extra`,
      "",
    ]) {
      expect(verifyIssuedVisitorToken(scopeA, forged, now)).toBe(null);
    }
  });

  it("rejects visitor-id bytes that only decode to the signed id", () => {
    const now = Date.UTC(2026, 0, 1);
    const [version, exp, , sig] = issueVisitorToken(scopeA, "�", now).split(
      ".",
    );
    // 0xFF is malformed UTF-8 and decodes to U+FFFD.
    const lossy = Buffer.from([0xff]).toString("base64url");
    expect(
      verifyIssuedVisitorToken(
        scopeA,
        `${version}.${exp}.${lossy}.${sig}`,
        now,
      ),
    ).toBe(null);
  });

  it("rejects a token issued for another workspace, agent or conversation", () => {
    const token = issueVisitorToken(scopeA, "vis_1");
    expect(verifyIssuedVisitorToken(scopeA, token)).not.toBe(null);
    for (const scope of [
      { ...scopeA, workspaceId: "ws_b" },
      { ...scopeA, agentId: "agt_2" },
      { ...scopeA, conversationId: "c_2" },
    ]) {
      expect(verifyIssuedVisitorToken(scope, token)).toBe(null);
    }
  });

  it("rejects the pre-#47 token format", () => {
    const legacy = createVisitorToken("agt_1", "c_1", "vis_1");
    expect(verifyIssuedVisitorToken(scopeA, legacy)).toBe(null);
  });
});

describe("visitor token on widget routes", () => {
  let workspaceId = "";
  let agentId = "";
  let conversationId = "";
  const visitorId = `vis_tok${RUN_ID}`;

  const readMessages = (token: string) =>
    appRouter.request(
      `${ORIGIN}/api/widget/${agentId}/conversations/${conversationId}/messages`,
      { headers: { origin: SITE, "x-visitor-token": token } },
    );

  beforeAll(async () => {
    const email = `vt-${RUN_ID}@example.com`;
    const signUp = await auth.api.signUpEmail({
      body: { email, password: PASSWORD, name: "Visitor Token Owner" },
    });
    createdUserIds.push(signUp.user.id);
    await db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.id, signUp.user.id));
    const signIn = await appRouter.request(`${ORIGIN}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email, password: PASSWORD }),
    });
    const cookie = signIn.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const org = await auth.api.createOrganization({
      body: {
        name: `VT Org ${RUN_ID}`,
        slug: `vt-${RUN_ID}`,
        userId: signUp.user.id,
      },
    });
    if (!org) throw new Error("Failed to create test organization");
    workspaceId = org.id;
    createdOrgIds.push(org.id);

    const res = await appRouter.request(
      `${ORIGIN}/api/organizations/${workspaceId}/agents`,
      {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, cookie },
        body: JSON.stringify({
          name: "Token Bot",
          slug: `vt-bot-${RUN_ID}`,
          systemPrompt: "Answer from verified sources only.",
        }),
      },
    );
    if (res.status !== 201) throw new Error(`agent create ${res.status}`);
    agentId = z
      .object({ agent: z.object({ id: z.string() }) })
      .parse(await res.json()).agent.id;
    // Public routes serve active agents to allowlisted sites only.
    await db
      .update(agent)
      .set({ status: "active" })
      .where(eq(agent.id, agentId));
    await db
      .insert(allowedDomain)
      .values({ agentId, domain: new URL(SITE).host });

    const [conv] = await db
      .insert(conversation)
      .values({ workspaceId, agentId, visitorId, channel: "widget" })
      .returning({ id: conversation.id });
    if (!conv) throw new Error("conversation insert failed");
    conversationId = conv.id;
  }, 30_000);

  afterAll(async () => {
    if (createdOrgIds.length > 0) {
      await db
        .delete(organization)
        .where(inArray(organization.id, createdOrgIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(user).where(inArray(user.id, createdUserIds));
    }
  }, 30_000);

  const scope = () => ({ workspaceId, agentId, conversationId });

  it("accepts a fresh token without re-issuing it", async () => {
    const res = await readMessages(issueVisitorToken(scope(), visitorId));
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Visitor-Token")).toBe(null);
  });

  it("rejects expired, tampered, foreign-workspace and pre-#47 tokens with 401", async () => {
    const expired = issueVisitorToken(
      scope(),
      visitorId,
      Date.now() - 31 * DAY_MS,
    );
    const [v, exp, id, sig] = issueVisitorToken(scope(), visitorId).split(
      ".",
    ) as [string, string, string, string];
    const tampered = `${v}.${Number(exp) + 3600}.${id}.${sig}`;
    const otherWorkspace = issueVisitorToken(
      { ...scope(), workspaceId: `${workspaceId}_other` },
      visitorId,
    );
    const legacy = createVisitorToken(agentId, conversationId, visitorId);
    for (const token of [expired, tampered, otherWorkspace, legacy]) {
      const res = await readMessages(token);
      expect(res.status).toBe(401);
      expect(z.object({ code: z.string() }).parse(await res.json()).code).toBe(
        "widget.invalid_visitor_token",
      );
    }
  });

  it("re-issues a token past half its life so an open widget keeps working", async () => {
    const ageing = issueVisitorToken(
      scope(),
      visitorId,
      Date.now() - 20 * DAY_MS,
    );
    const res = await readMessages(ageing);
    expect(res.status).toBe(200);
    const fresh = res.headers.get("X-Visitor-Token");
    expect(fresh).toBeTruthy();
    const before = verifyIssuedVisitorToken(scope(), ageing);
    const after = verifyIssuedVisitorToken(scope(), fresh ?? undefined);
    expect(after?.visitorId).toBe(visitorId);
    expect(after!.exp).toBeGreaterThan(before!.exp);
    // Still valid after the old one would have expired.
    expect(
      verifyIssuedVisitorToken(
        scope(),
        fresh ?? undefined,
        Date.now() + 15 * DAY_MS,
      ),
    ).not.toBe(null);
    expect((await readMessages(fresh!)).status).toBe(200);
  });

  it("chat stream issues expiring tokens and never leaks the internal one", async () => {
    const send = (headers: Record<string, string>, body: object) =>
      appRouter.request(`${ORIGIN}/api/widget/${agentId}/chat/stream`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: SITE,
          ...headers,
        },
        body: JSON.stringify({
          ...body,
          messages: [{ role: "user", content: "Hello there" }],
        }),
      });

    const first = await send({}, { visitorId: `vis_s${RUN_ID}` });
    expect(first.status).toBe(200);
    await first.text();
    const convId = first.headers.get("X-Conversation-Id") ?? "";
    const token = first.headers.get("X-Visitor-Token") ?? "";
    expect(token.startsWith("v1.")).toBe(true);
    const streamScope = { workspaceId, agentId, conversationId: convId };
    expect(verifyIssuedVisitorToken(streamScope, token)?.visitorId).toBe(
      `vis_s${RUN_ID}`,
    );

    // The issued token continues the conversation and is re-issued.
    const second = await send(
      { "x-visitor-token": token },
      { conversationId: convId },
    );
    expect(second.status).toBe(200);
    await second.text();
    expect(second.headers.get("X-Conversation-Id")).toBe(convId);
    expect(
      verifyIssuedVisitorToken(
        streamScope,
        second.headers.get("X-Visitor-Token") ?? undefined,
      ),
    ).not.toBe(null);

    // A stored pre-#47 token is refused; the widget then starts a new session.
    const legacy = await send(
      {
        "x-visitor-token": createVisitorToken(
          agentId,
          convId,
          `vis_s${RUN_ID}`,
        ),
      },
      { conversationId: convId },
    );
    expect(legacy.status).toBe(401);
  }, 30_000);
});
