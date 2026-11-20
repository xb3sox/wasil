import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { db } from "@/lib/db";
import { seedOrg, uniq } from "./helpers";
import { emitWebhooks } from "@/lib/server/integrations";
import { dispatchDueOutboxEvents, outboxBackoffMs } from "@/lib/server/outbox";

/**
 * ISSUE-126 (D38) integration suite — transactional outbox dispatch.
 *
 * emitWebhooks now PERSISTS FIRST (OutboxEvent row) and the worker's
 * dispatcher delivers. This file pins:
 *  - emitWebhooks writes exactly one outbox row (orgId, event, payload JSON);
 *  - dispatch signs + delivers to every matching ACTIVE endpoint, with the
 *    body id = the outbox row id (stable across retry passes — receiver-side
 *    dedupe), the createdAt = event creation time (byte-stable body), and a
 *    correct x-wasil-signature HMAC over the exact bytes sent;
 *  - retry law: retries ONLY while ≥1 endpoint matched AND all failed —
 *    backoff gate (nextAttemptAt) pushes the next pass; a single healthy
 *    endpoint marks the event delivered;
 *  - dead-letter at attempt exhaustion (deliveredAt set + lastError note —
 *    deliveredAt means "removed from queue");
 *  - non-matching/inactive endpoints are never contacted.
 *
 * fetch is stubbed at the global (ssrf.test.ts pattern); IP-literal URLs skip
 * DNS in the fetch guard, keeping the suite deterministic. Endpoint secrets
 * are seeded as legacy plaintext (decryptField passthrough — same trust path
 * production uses for pre-encryption rows).
 */

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(async () => {
  // The dispatcher scan is GLOBAL across orgs — other suites (takeover,
  // chat-engine escalations/leads) legitimately leave undelivered rows
  // behind. Wipe the table so exact dispatch counts stay deterministic
  // regardless of file execution order; every test here seeds its own rows.
  await db.outboxEvent.deleteMany({});
});

const OK_URL = "https://1.1.1.1/hook";
const BAD_URL = "https://8.8.8.8/hook";

function stubFetch(statusByOrigin: Record<string, number>) {
  return vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = String(input);
    for (const [origin, status] of Object.entries(statusByOrigin)) {
      if (url.startsWith(origin)) return new Response("ok", { status });
    }
    return new Response("ok", { status: 200 });
  });
}

/** Waits out emitWebhooks' fire-and-forget insert (one local write). */
async function waitForOutboxRow(orgId: string): Promise<void> {
  await vi.waitFor(async () => {
    expect(await db.outboxEvent.count({ where: { orgId } })).toBe(1);
  }, { timeout: 2_000 });
}

async function seedEndpoint(
  orgId: string,
  opts: { url?: string; events?: string[]; active?: boolean; failCount?: number } = {},
) {
  return db.webhookEndpoint.create({
    data: {
      orgId,
      url: opts.url ?? OK_URL,
      secret: uniq("whsec_plain_"),
      events: JSON.stringify(opts.events ?? ["lead.created", "conversation.escalated"]),
      ...(opts.active !== undefined ? { active: opts.active } : {}),
      ...(opts.failCount !== undefined ? { failCount: opts.failCount } : {}),
    },
  });
}

describe("emitWebhooks — persist first", () => {
  it("writes exactly one OutboxEvent row with the event + JSON payload", async () => {
    const org = await seedOrg();
    emitWebhooks(org.id, "lead.created", { leadId: "l1", name: "سارة" });
    await waitForOutboxRow(org.id);

    const row = await db.outboxEvent.findFirst({ where: { orgId: org.id } });
    expect(row!.event).toBe("lead.created");
    expect(JSON.parse(row!.payload)).toEqual({ leadId: "l1", name: "سارة" });
    expect(row!.deliveredAt).toBeNull();
    expect(row!.attempts).toBe(0);
    // The dispatcher scan is GLOBAL (all orgs) — remove this row so the next
    // test's dispatch count isn't polluted by this test's leftover.
    await db.outboxEvent.delete({ where: { id: row!.id } });
  });
});

describe("dispatch — delivery contract", () => {
  it("signs and delivers to every matching endpoint; body id = outbox row id; HMAC over exact bytes", async () => {
    const org = await seedOrg();
    await seedEndpoint(org.id);
    const second = await seedEndpoint(org.id, { url: BAD_URL });

    emitWebhooks(org.id, "lead.created", { leadId: "l1" });
    await waitForOutboxRow(org.id);
    const row = (await db.outboxEvent.findFirst({ where: { orgId: org.id } }))!;

    const fetchMock = stubFetch({ [BAD_URL]: 200 });
    vi.stubGlobal("fetch", fetchMock);

    expect(await dispatchDueOutboxEvents(10)).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Both deliveries carry the stable outbox id + event-scoped headers.
    for (const call of fetchMock.mock.calls) {
      const init = call[1] as RequestInit;
      const headers = init.headers as Record<string, string>;
      const body = JSON.parse(init.body as string) as { event: string; id: string; createdAt: string };
      expect(body.id).toBe(row.id);
      expect(body.event).toBe("lead.created");
      expect(headers["x-wasil-event"]).toBe("lead.created");
      // Signature is a correct HMAC-SHA256 over the EXACT body bytes, keyed
      // by the endpoint's stored secret.
      const endpointUrl = String(call[0]);
      const ep = endpointUrl === BAD_URL ? second : await db.webhookEndpoint.findFirst({ where: { url: OK_URL, orgId: org.id } });
      const expected = `sha256=${createHmac("sha256", ep!.secret).update(init.body as string).digest("hex")}`;
      expect(headers["x-wasil-signature"]).toBe(expected);
    }

    const after = await db.outboxEvent.findUnique({ where: { id: row.id } });
    expect(after!.deliveredAt).not.toBeNull();
    expect(after!.attempts).toBe(1);
    expect(after!.lastError).toBeNull();
  });

  it("skips endpoints that do not subscribe to the event (or are inactive)", async () => {
    const org = await seedOrg();
    await seedEndpoint(org.id, { events: ["appointment.created"] }); // wrong event
    await seedEndpoint(org.id, { active: false }); // inactive

    emitWebhooks(org.id, "lead.created", { leadId: "l1" });
    await waitForOutboxRow(org.id);

    const fetchMock = stubFetch({});
    vi.stubGlobal("fetch", fetchMock);
    expect(await dispatchDueOutboxEvents(10)).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();

    // Nothing to deliver to → the event is still removed from the queue.
    const row = await db.outboxEvent.findFirst({ where: { orgId: org.id } });
    expect(row!.deliveredAt).not.toBeNull();
  });
});

describe("retry law — all-failed only", () => {
  it("schedules a backoff retry when EVERY matching endpoint fails", async () => {
    const org = await seedOrg();
    await seedEndpoint(org.id, { url: BAD_URL });

    emitWebhooks(org.id, "lead.created", { leadId: "l1" });
    await waitForOutboxRow(org.id);
    const row = (await db.outboxEvent.findFirst({ where: { orgId: org.id } }))!;

    vi.stubGlobal("fetch", stubFetch({ [BAD_URL]: 500 }));
    expect(await dispatchDueOutboxEvents(10)).toBe(1);

    const after = await db.outboxEvent.findUnique({ where: { id: row.id } });
    expect(after!.deliveredAt).toBeNull();
    expect(after!.attempts).toBe(1);
    expect(after!.lastError).toContain("failed");
    // Backoff gate: next pass is ~30s out.
    const delay = after!.nextAttemptAt.getTime() - Date.now();
    expect(delay).toBeGreaterThan(25_000);
    expect(delay).toBeLessThanOrEqual(30_000);
    // Not due yet → a dispatch pass skips it entirely.
    expect(await dispatchDueOutboxEvents(10)).toBe(0);

    // The retry pass delivers when the endpoint recovers — same stable id.
    vi.stubGlobal("fetch", stubFetch({ [BAD_URL]: 200 }));
    await db.outboxEvent.update({ where: { id: row.id }, data: { nextAttemptAt: new Date(Date.now() - 1_000) } });
    expect(await dispatchDueOutboxEvents(10)).toBe(1);
    const done = await db.outboxEvent.findUnique({ where: { id: row.id } });
    expect(done!.deliveredAt).not.toBeNull();
    expect(done!.attempts).toBe(2);
    expect(done!.lastError).toBeNull();
  });

  it("marks the event delivered when at least one endpoint succeeds — no sibling re-spam", async () => {
    const org = await seedOrg();
    await seedEndpoint(org.id); // healthy
    await seedEndpoint(org.id, { url: BAD_URL }); // failing sibling

    emitWebhooks(org.id, "lead.created", { leadId: "l1" });
    await waitForOutboxRow(org.id);
    const row = (await db.outboxEvent.findFirst({ where: { orgId: org.id } }))!;

    vi.stubGlobal("fetch", stubFetch({ [BAD_URL]: 500 }));
    expect(await dispatchDueOutboxEvents(10)).toBe(1);

    const after = await db.outboxEvent.findUnique({ where: { id: row.id } });
    expect(after!.deliveredAt).not.toBeNull(); // healthy endpoint got it → done
    expect(after!.attempts).toBe(1);
    // The failing endpoint's own bookkeeping governs it (failCount++), not an
    // event-level retry.
    const endpoints = await db.webhookEndpoint.findMany({ where: { orgId: org.id }, orderBy: { url: "asc" } });
    expect(endpoints.find((e) => e.url === BAD_URL)!.failCount).toBe(1);
    expect(endpoints.find((e) => e.url === OK_URL)!.failCount).toBe(0);
  });

  it("dead-letters at attempt exhaustion: deliveredAt set + lastError note", async () => {
    const org = await seedOrg();
    await seedEndpoint(org.id, { url: BAD_URL });

    const row = await db.outboxEvent.create({
      // nextAttemptAt explicitly in the past — the schema default collides
      // with the immediate dispatch scan at the same-millisecond boundary.
      data: { orgId: org.id, event: "lead.created", payload: JSON.stringify({ leadId: "l1" }), attempts: 4, maxAttempts: 5, nextAttemptAt: new Date(Date.now() - 1_000) },
    });
    vi.stubGlobal("fetch", stubFetch({ [BAD_URL]: 500 }));
    expect(await dispatchDueOutboxEvents(10)).toBe(1);

    const after = await db.outboxEvent.findUnique({ where: { id: row.id } });
    expect(after!.attempts).toBe(5);
    expect(after!.deliveredAt).not.toBeNull(); // removed from queue…
    expect(after!.lastError).toContain("dead-lettered"); // …as a dead letter, with the reason
  });

  it("backoff schedule: 30s → 1m → 2m → … capped at 15 minutes", () => {
    expect(outboxBackoffMs(1)).toBe(30_000);
    expect(outboxBackoffMs(2)).toBe(60_000);
    expect(outboxBackoffMs(3)).toBe(120_000);
    expect(outboxBackoffMs(10)).toBe(15 * 60_000);
  });
});
