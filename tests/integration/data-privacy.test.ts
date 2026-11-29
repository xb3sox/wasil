import { describe, expect, it } from "vitest";
import { GET as exportGET } from "@/app/api/data/export/route";
import { POST as deleteAllPOST } from "@/app/api/data/delete-all/route";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/server/auth";
import { getStorage } from "@/lib/server/storage";
import { authHeaders, buildRequest, callRoute, seedMembership, seedOrg, seedSessionFor, uniq, uniqueIp } from "./helpers";

/**
 * ISSUE-029 (D45) — PDPL data-subject controls regression-pinned:
 *  - the full JSON export must carry EVERY personal-data class in the data
 *    map (docs/data-map.md), including notifications (they embed contact
 *    PII in escalation/lead titles — the same reason retention sweeps them)
 *    with truncation declared, never silent;
 *  - destructive delete must cascade the org AND purge stored knowledge-file
 *    objects (they live outside the DB — D42), leaving no orphan behind.
 */

const PASSWORD = "delete-proof-123";

async function ownerWithPii() {
  const org = await seedOrg();
  const user = await db.user.create({
    data: { email: `${uniq("owner")}@tests.local`, name: uniq("Owner"), passwordHash: await hashPassword(PASSWORD) },
  });
  await seedMembership(user.id, org.id, "OWNER");
  const token = await seedSessionFor(user.id);

  // PII rows across map classes.
  const contact = await db.contact.create({
    data: { orgId: org.id, name: uniq("Visitor"), phone: "+966500000000", visitorId: uniq("vis") },
  });
  const notification = await db.notification.create({
    data: { orgId: org.id, type: "LEAD", title: `Lead ${contact.name} +966500000000`, body: "pii" },
  });
  // FILE knowledge source + its stored object (D42 local backend).
  const key = `knowledge/${org.id}/${uniq("doc")}.txt`;
  await getStorage().put(key, new TextEncoder().encode("personal data inside an uploaded file"), "text/plain");
  const source = await db.knowledgeSource.create({
    data: { orgId: org.id, type: "FILE", title: "uploaded.txt", location: key, status: "READY" },
  });
  return { org, token, contact, notification, source, key };
}

describe("GET /api/data/export — data-map completeness", () => {
  it("carries notifications (contact PII) alongside the other map classes, with declared caps", async () => {
    const { org, token, contact, notification } = await ownerWithPii();
    const req = buildRequest("/api/data/export", { method: "GET" });
    const res = await callRoute(exportGET, req, { scopeHeaders: authHeaders(token, org.id, uniqueIp()) });
    expect(res.status).toBe(200);
    const { json } = (await res.json()) as { json: string };
    const payload = JSON.parse(json) as Record<string, unknown>;

    // Map classes present (spot-check the PII-bearing ones + the new one).
    expect(Array.isArray(payload.contacts)).toBe(true);
    expect(Array.isArray(payload.notifications)).toBe(true);
    const notifs = payload.notifications as Array<{ id: string; title: string }>;
    expect(notifs.some((n) => n.id === notification.id && n.title.includes(contact.name ?? ""))).toBe(true);
    const contacts = payload.contacts as Array<{ id: string }>;
    expect(contacts.some((c) => c.id === contact.id)).toBe(true);

    // Truncation is declared, never silent — notifications included (D45).
    const truncated = payload.truncated as Record<string, number>;
    expect(truncated.notifications).toBe(0);
    expect(typeof truncated.conversations).toBe("number");
  });
});

describe("POST /api/data/delete-all — cascade + stored-object purge", () => {
  it("wipes org rows AND the uploaded file object (no orphan outside the DB)", async () => {
    const { org, token, contact, notification, source, key } = await ownerWithPii();
    expect(await getStorage().exists(key)).toBe(true); // the object is real

    const req = buildRequest("/api/data/delete-all", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirmName: org.name, password: PASSWORD }),
    });
    const res = await callRoute(deleteAllPOST, req, { scopeHeaders: authHeaders(token, org.id, uniqueIp()) });
    expect(res.status).toBe(200);

    // DB: org + every cascaded personal-data row is gone.
    expect(await db.organization.findUnique({ where: { id: org.id } })).toBeNull();
    expect(await db.contact.findUnique({ where: { id: contact.id } })).toBeNull();
    expect(await db.notification.findUnique({ where: { id: notification.id } })).toBeNull();
    expect(await db.knowledgeSource.findUnique({ where: { id: source.id } })).toBeNull();
    // Storage: the uploaded file object is purged too (D45 gap fix).
    expect(await getStorage().exists(key)).toBe(false);
  });

  it("still refuses on a wrong password (re-auth proof intact)", async () => {
    const { org, token } = await ownerWithPii();
    const req = buildRequest("/api/data/delete-all", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirmName: org.name, password: "not-the-password" }),
    });
    const res = await callRoute(deleteAllPOST, req, { scopeHeaders: authHeaders(token, org.id, uniqueIp()) });
    expect(res.status).toBe(403);
    expect(await db.organization.findUnique({ where: { id: org.id } })).not.toBeNull();
  });
});
