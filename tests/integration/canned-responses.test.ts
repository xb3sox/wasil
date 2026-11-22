import { describe, expect, it } from "vitest";
import { GET as cannedGET, POST as cannedPOST } from "@/app/api/canned-responses/route";
import { DELETE as cannedDELETE, PATCH as cannedPATCH } from "@/app/api/canned-responses/[id]/route";
import { db } from "@/lib/db";
import {
  authHeaders,
  buildRequest,
  callRoute,
  jsonOf,
  seedMembership,
  seedOrg,
  seedSessionFor,
  seedUser,
  uniqueIp,
} from "./helpers";

/**
 * ISSUE-127 C2 — org-scoped canned responses (the composer reply kit).
 * Pins the guard + tenant-isolation + validation contracts:
 *  - /api/canned-responses: VIEWER read, SUPPORT_AGENT create (zod: title
 *    1..80, body 1..2000, trimmed).
 *  - /api/canned-responses/[id]: SUPPORT_AGENT update/delete, org-scoped
 *    (foreign org's id → indistinguishable 404), at-least-one-field PATCH.
 *  - List order: createdAt ASC (stable picker order).
 *  - Audit rows for every mutation.
 */

interface CannedDTO {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

async function actor(role = "SUPPORT_AGENT") {
  const org = await seedOrg();
  const user = await seedUser();
  await seedMembership(user.id, org.id, role);
  const token = await seedSessionFor(user.id);
  return { org, user, token };
}

function jsonReq(url: string, method: string, body: unknown) {
  return buildRequest(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/canned-responses — create", () => {
  it("creates for SUPPORT_AGENT, returns the DTO, and writes the audit row", async () => {
    const { org, token } = await actor();
    const res = await callRoute(
      cannedPOST,
      jsonReq("/api/canned-responses", "POST", { title: "شحن داخل الرياض", body: "الشحن 20 ريالًا خلال 24 ساعة." }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
    );
    expect(res.status).toBe(201);
    const body = await jsonOf<CannedDTO>(res);
    expect(body.title).toBe("شحن داخل الرياض");
    expect(body.body).toBe("الشحن 20 ريالًا خلال 24 ساعة.");
    expect(typeof body.id).toBe("string");
    expect(body.createdAt).toBeTruthy();

    expect(await db.cannedResponse.findUnique({ where: { id: body.id } })).toMatchObject({ orgId: org.id });
    expect(
      await db.auditEvent.count({ where: { orgId: org.id, action: "canned_response.create" } }),
    ).toBe(1);
  });

  it("rejects VIEWER (403 — read-only role)", async () => {
    const { org, token } = await actor("VIEWER");
    const res = await callRoute(
      cannedPOST,
      jsonReq("/api/canned-responses", "POST", { title: "t", body: "b" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()) },
    );
    expect(res.status).toBe(403);
    expect(await db.cannedResponse.count({ where: { orgId: org.id } })).toBe(0);
  });

  it("rejects invalid payloads (zod, 400)", async () => {
    const { org, token } = await actor();
    const ip = uniqueIp();
    const cases: unknown[] = [
      {}, // missing both
      { title: "t" }, // missing body
      { body: "b" }, // missing title
      { title: "   ", body: "b" }, // whitespace-only title (trimmed)
      { title: "t", body: "   " }, // whitespace-only body (trimmed)
      { title: "x".repeat(81), body: "b" }, // title > 80
      { title: "t", body: "x".repeat(2001) }, // body > 2000
    ];
    for (const payload of cases) {
      const res = await callRoute(
        cannedPOST,
        jsonReq("/api/canned-responses", "POST", payload),
        { scopeHeaders: authHeaders(token, org.id, ip) },
      );
      expect(res.status).toBe(400);
    }
    expect(await db.cannedResponse.count({ where: { orgId: org.id } })).toBe(0);
  });
});

describe("GET /api/canned-responses — list", () => {
  it("returns only this org's rows, oldest first (stable picker order)", async () => {
    const { org, token } = await actor();

    // Explicit createdAt values — rapid same-ms creates would make the
    // ordering assertion flaky.
    const now = Date.now();
    for (let i = 0; i < 3; i++) {
      await db.cannedResponse.create({
        data: { orgId: org.id, title: `r${i}`, body: `b${i}`, createdAt: new Date(now - (3 - i) * 60_000) },
      });
    }
    // Foreign org row — must never leak into the list.
    const orgB = await seedOrg();
    await db.cannedResponse.create({ data: { orgId: orgB.id, title: "foreign", body: "x" } });

    const res = await callRoute(cannedGET, buildRequest("/api/canned-responses"), {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
    });
    expect(res.status).toBe(200);
    const body = await jsonOf<{ cannedResponses: CannedDTO[] }>(res);
    expect(body.cannedResponses.map((c) => c.title)).toEqual(["r0", "r1", "r2"]);
  });

  it("allows VIEWER (read-only) and rejects the unauthenticated (401)", async () => {
    const { org, token } = await actor("VIEWER");
    const ok = await callRoute(cannedGET, buildRequest("/api/canned-responses"), {
      scopeHeaders: authHeaders(token, org.id, uniqueIp()),
    });
    expect(ok.status).toBe(200);

    const anon = await callRoute(cannedGET, buildRequest("/api/canned-responses"), {
      scopeHeaders: { "sec-fetch-site": "same-origin" },
    });
    expect(anon.status).toBe(401);
  });
});

describe("PATCH /api/canned-responses/[id] — update", () => {
  it("updates title/body for SUPPORT_AGENT and writes the audit row", async () => {
    const { org, token } = await actor();
    const row = await db.cannedResponse.create({
      data: { orgId: org.id, title: "old", body: "old body" },
    });

    const res = await callRoute(
      cannedPATCH,
      jsonReq(`/api/canned-responses/${row.id}`, "PATCH", { title: "جديد", body: "نص جديد" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: row.id } },
    );
    expect(res.status).toBe(200);
    const body = await jsonOf<CannedDTO>(res);
    expect(body.title).toBe("جديد");
    expect(body.body).toBe("نص جديد");
    expect(await db.cannedResponse.findUnique({ where: { id: row.id } })).toMatchObject({ title: "جديد" });
    expect(
      await db.auditEvent.count({ where: { orgId: org.id, action: "canned_response.update" } }),
    ).toBe(1);
  });

  it("rejects an empty PATCH (no fields, 400) and out-of-bounds values", async () => {
    const { org, token } = await actor();
    const row = await db.cannedResponse.create({ data: { orgId: org.id, title: "t", body: "b" } });
    const ip = uniqueIp();

    for (const payload of [{}, { title: "" }, { body: "x".repeat(2001) }, { title: "x".repeat(81) }]) {
      const res = await callRoute(
        cannedPATCH,
        jsonReq(`/api/canned-responses/${row.id}`, "PATCH", payload),
        { scopeHeaders: authHeaders(token, org.id, ip), params: { id: row.id } },
      );
      expect(res.status).toBe(400);
    }
    // Nothing applied.
    expect(await db.cannedResponse.findUnique({ where: { id: row.id } })).toMatchObject({ title: "t" });
  });

  it("rejects VIEWER (403) and a foreign org's id (404, indistinguishable)", async () => {
    const { org } = await actor();
    const row = await db.cannedResponse.create({ data: { orgId: org.id, title: "t", body: "b" } });

    // VIEWER cannot edit.
    const viewer = await actor("VIEWER");
    const forbidden = await callRoute(
      cannedPATCH,
      jsonReq(`/api/canned-responses/${row.id}`, "PATCH", { title: "no" }),
      { scopeHeaders: authHeaders(viewer.token, viewer.org.id, uniqueIp()), params: { id: row.id } },
    );
    expect(forbidden.status).toBe(403);

    // Org B cannot edit org A's row — and cannot even learn it exists.
    const orgB = await actor();
    const notFound = await callRoute(
      cannedPATCH,
      jsonReq(`/api/canned-responses/${row.id}`, "PATCH", { title: "steal" }),
      { scopeHeaders: authHeaders(orgB.token, orgB.org.id, uniqueIp()), params: { id: row.id } },
    );
    expect(notFound.status).toBe(404);
    expect(await db.cannedResponse.findUnique({ where: { id: row.id } })).toMatchObject({ title: "t" });
  });
});

describe("DELETE /api/canned-responses/[id] — remove", () => {
  it("deletes for SUPPORT_AGENT and writes the audit row", async () => {
    const { org, token } = await actor();
    const row = await db.cannedResponse.create({
      data: { orgId: org.id, title: "قديم", body: "b" },
    });

    const res = await callRoute(
      cannedDELETE,
      buildRequest(`/api/canned-responses/${row.id}`, { method: "DELETE" }),
      { scopeHeaders: authHeaders(token, org.id, uniqueIp()), params: { id: row.id } },
    );
    expect(res.status).toBe(200);
    expect(await jsonOf<{ ok: boolean }>(res)).toEqual({ ok: true });
    expect(await db.cannedResponse.findUnique({ where: { id: row.id } })).toBeNull();
    expect(
      await db.auditEvent.count({ where: { orgId: org.id, action: "canned_response.delete" } }),
    ).toBe(1);
  });

  it("rejects VIEWER (403) and a foreign org's id (404)", async () => {
    const { org } = await actor();
    const row = await db.cannedResponse.create({ data: { orgId: org.id, title: "t", body: "b" } });

    const viewer = await actor("VIEWER");
    const forbidden = await callRoute(
      cannedDELETE,
      buildRequest(`/api/canned-responses/${row.id}`, { method: "DELETE" }),
      { scopeHeaders: authHeaders(viewer.token, viewer.org.id, uniqueIp()), params: { id: row.id } },
    );
    expect(forbidden.status).toBe(403);

    const orgB = await actor();
    const notFound = await callRoute(
      cannedDELETE,
      buildRequest(`/api/canned-responses/${row.id}`, { method: "DELETE" }),
      { scopeHeaders: authHeaders(orgB.token, orgB.org.id, uniqueIp()), params: { id: row.id } },
    );
    expect(notFound.status).toBe(404);
    // Still intact after both attempts.
    expect(await db.cannedResponse.findUnique({ where: { id: row.id } })).not.toBeNull();
  });
});
