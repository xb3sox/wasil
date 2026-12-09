/**
 * Issue #524: Zendesk, HubSpot and Freshdesk adapters behind
 * `IEscalationProvider`. Requests go to a fake HTTP client answering from
 * recorded vendor fixtures; webhook bodies are recorded vendor payloads.
 * No vendor is called.
 */
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  fakeHelpdeskHttp,
  helpdeskFixture,
  helpdeskFixtureText,
} from "../../test/fake-helpdesk-http";
import {
  createFreshdeskEscalationAdapter,
  parseFreshdeskWebhook,
} from "./freshdesk-adapter";
import { buildHandoffTranscript, htmlToText } from "./helpdesk-common";
import { normalizeHelpdeskAccountId } from "./helpdesk-service";
import {
  createHubspotEscalationAdapter,
  parseHubspotWebhook,
} from "./hubspot-adapter";
import {
  createZendeskEscalationAdapter,
  parseZendeskWebhook,
} from "./zendesk-adapter";

import type { EscalationHandoffInput } from "../core/contracts";

const INPUT: EscalationHandoffInput = {
  workspaceId: "ws_524",
  conversationId: "conv_524",
  customer: { visitorId: "vis_1", email: "sara@example.com", name: "Sara" },
  recentMessages: [
    {
      role: "visitor",
      content: "Where is my refund?",
      timestamp: new Date("2025-01-15T06:10:00Z"),
    },
    {
      role: "agent",
      content: "Let me get a teammate for you.",
      timestamp: new Date("2025-01-15T06:10:05Z"),
    },
  ],
  attachments: [
    {
      filename: "receipt.png",
      mimeType: "image/png",
      sizeBytes: 10,
      downloadUrl: "https://files.invalid/receipt.png",
    },
  ],
  reason: "user_request",
};
const ANONYMOUS: EscalationHandoffInput = {
  ...INPUT,
  customer: { visitorId: "vis_2" },
  attachments: undefined,
};

const basic = (credentials: string) =>
  `Basic ${Buffer.from(credentials).toString("base64")}`;

describe("handoff transcript", () => {
  it("carries the reason, the contact, every message and attachment links", () => {
    const text = buildHandoffTranscript(INPUT);
    expect(text).toContain("Reason: The customer asked for a person.");
    expect(text).toContain("Customer: Sara <sara@example.com> (visitor vis_1)");
    expect(text).toContain(
      "[2025-01-15T06:10:00.000Z] Customer: Where is my refund?",
    );
    expect(text).toContain(
      "[2025-01-15T06:10:05.000Z] AI assistant: Let me get a teammate for you.",
    );
    expect(text).toContain("receipt.png: https://files.invalid/receipt.png");
  });

  it("turns a helpdesk's HTML reply into plain text", () => {
    expect(
      htmlToText("<p>Hi&nbsp;Sara,</p><p>a &lt;b&gt; &amp; c<br/>d</p>"),
    ).toBe("Hi Sara,\na <b> & c\nd");
  });
});

describe("helpdesk account ids", () => {
  it("keeps only a vendor subdomain or a Hub ID", () => {
    expect(
      normalizeHelpdeskAccountId("zendesk", "https://ACME.zendesk.com/agent"),
    ).toBe("acme");
    expect(
      normalizeHelpdeskAccountId("freshdesk", "acme-support.freshdesk.com"),
    ).toBe("acme-support");
    expect(normalizeHelpdeskAccountId("freshdesk", "acme")).toBe("acme");
    expect(normalizeHelpdeskAccountId("hubspot", " 48807704 ")).toBe(
      "48807704",
    );
    // Never another host: API URLs are built from this value.
    expect(normalizeHelpdeskAccountId("zendesk", "evil.com/x")).toBeNull();
    expect(normalizeHelpdeskAccountId("zendesk", "169.254.169.254")).toBeNull();
    expect(
      normalizeHelpdeskAccountId("freshdesk", "a.b.freshdesk.com"),
    ).toBeNull();
    expect(normalizeHelpdeskAccountId("hubspot", "acme")).toBeNull();
  });
});

describe("Zendesk adapter", () => {
  const config = {
    subdomain: "acme",
    email: "agent@acme.test",
    apiToken: "zd-token-123",
    webhookSecret: "zd-signing-secret",
  };

  it("opens a ticket for the requester with the transcript as an internal comment", async () => {
    const http = fakeHelpdeskHttp([
      {
        method: "POST",
        url: "https://acme.zendesk.com/api/v2/tickets.json",
        status: 201,
        fixture: "zendesk-ticket-created",
      },
    ]);
    const adapter = createZendeskEscalationAdapter(config, http);
    const out = await adapter.createHandoff(INPUT);

    expect(out).toEqual({
      externalConversationId: "35436",
      inboxId: "zendesk",
      status: "queued",
      onlineAgents: 0,
      available: false,
    });
    expect(http.requests).toHaveLength(1);
    const [req] = http.requests;
    expect(req?.headers.authorization).toBe(
      basic("agent@acme.test/token:zd-token-123"),
    );
    expect(req?.redirect).toBe("error");
    expect(req?.body).toMatchObject({
      ticket: {
        subject: "Chat handoff from Sara",
        external_id: "conv_524",
        requester: { email: "sara@example.com", name: "Sara" },
        comment: { public: false, body: buildHandoffTranscript(INPUT) },
      },
    });
  });

  it("finds or creates an anonymous visitor by a workspace-scoped external id", async () => {
    const http = fakeHelpdeskHttp([
      {
        method: "GET",
        url: "https://acme.zendesk.com/api/v2/users/search.json?external_id=ws_524%3Avis_2",
        fixture: "zendesk-user-search-empty",
      },
      {
        method: "POST",
        url: "https://acme.zendesk.com/api/v2/users.json",
        status: 201,
        fixture: "zendesk-user-created",
      },
      {
        method: "POST",
        url: "https://acme.zendesk.com/api/v2/tickets.json",
        status: 201,
        fixture: "zendesk-ticket-created",
      },
    ]);
    const adapter = createZendeskEscalationAdapter(config, http);
    await adapter.createHandoff(ANONYMOUS);

    expect(http.requests.map((r) => r.method)).toEqual(["GET", "POST", "POST"]);
    expect(http.requests[1]?.body).toEqual({
      user: { name: "Website visitor", external_id: "ws_524:vis_2" },
    });
    expect(http.requests[2]?.body).toMatchObject({
      ticket: { requester_id: 9873843 },
    });
  });

  it("adds a visitor follow-up as an internal note", async () => {
    const http = fakeHelpdeskHttp([
      {
        method: "PUT",
        url: "https://acme.zendesk.com/api/v2/tickets/35436.json",
        fixture: "zendesk-ticket-updated",
      },
    ]);
    const adapter = createZendeskEscalationAdapter(config, http);
    await adapter.sendMessage("ws_524", "35436", "Any news?");
    expect(http.requests[0]?.body).toEqual({
      ticket: {
        comment: {
          body: "Customer wrote (via the AI assistant chat):\nAny news?",
          public: false,
        },
      },
    });
  });

  it("fails on an error status without echoing the vendor body", async () => {
    const http = fakeHelpdeskHttp([
      {
        method: "POST",
        url: "https://acme.zendesk.com/api/v2/tickets.json",
        status: 401,
        body: { error: "Couldn't authenticate you", token: "zd-token-123" },
      },
    ]);
    const adapter = createZendeskEscalationAdapter(config, http);
    await expect(adapter.createHandoff(INPUT)).rejects.toThrow(
      "Zendesk: create ticket failed (401)",
    );
    await expect(adapter.createHandoff(INPUT)).rejects.not.toThrow(/zd-token/);
  });

  describe("webhook signature", () => {
    const raw = helpdeskFixtureText("zendesk-event-comment-added-staff");
    const timestamp = "2025-01-15T06:20:42Z";
    const now = () => Date.parse(timestamp) + 30_000;
    const sign = (secret: string, ts = timestamp) =>
      createHmac("sha256", secret).update(`${ts}${raw}`).digest("base64");

    it("accepts the signing secret's HMAC of timestamp + body", () => {
      const adapter = createZendeskEscalationAdapter(config, { now });
      expect(
        adapter.verifyWebhookSignature(
          sign(config.webhookSecret),
          raw,
          timestamp,
        ),
      ).toBe(true);
    });

    it("refuses another secret, a changed body, a stale timestamp or no secret", () => {
      const adapter = createZendeskEscalationAdapter(config, { now });
      expect(
        adapter.verifyWebhookSignature(sign("other-secret"), raw, timestamp),
      ).toBe(false);
      expect(
        adapter.verifyWebhookSignature(
          sign(config.webhookSecret),
          `${raw} `,
          timestamp,
        ),
      ).toBe(false);
      expect(
        adapter.verifyWebhookSignature(
          sign(config.webhookSecret),
          raw,
          undefined,
        ),
      ).toBe(false);
      const stale = "2025-01-15T06:00:00Z";
      expect(
        adapter.verifyWebhookSignature(
          sign(config.webhookSecret, stale),
          raw,
          stale,
        ),
      ).toBe(false);
      const unsigned = createZendeskEscalationAdapter(
        { ...config, webhookSecret: undefined },
        { now },
      );
      expect(unsigned.verifyWebhookSignature(sign(""), raw, timestamp)).toBe(
        false,
      );
    });
  });

  it("parses recorded ticket events", () => {
    expect(
      parseZendeskWebhook(helpdeskFixture("zendesk-event-comment-added-staff")),
    ).toEqual([
      {
        deliveryId: "2ba2a985-7d94-4a3f-92be-cd330679b6fa",
        ticketId: "35436",
        type: "agent_reply",
        body: "Hi Sara, I have refunded your order. It shows in 3 days.",
      },
    ]);
    // The customer's own comment is not an agent reply.
    expect(
      parseZendeskWebhook(
        helpdeskFixture("zendesk-event-comment-added-customer"),
      ),
    ).toEqual([]);
    expect(
      parseZendeskWebhook(helpdeskFixture("zendesk-event-status-solved")),
    ).toEqual([
      {
        deliveryId: "ca74d97a-ae8c-40e9-b8a8-37e3ae0afedf",
        ticketId: "35436",
        type: "resolved",
      },
    ]);
    expect(
      parseZendeskWebhook(helpdeskFixture("zendesk-event-status-reopened")),
    ).toEqual([
      {
        deliveryId: "0d3b5e1c-8f7a-4a8e-b0a4-6b1d1f9e7c22",
        ticketId: "35436",
        type: "reopened",
      },
    ]);
    expect(
      parseZendeskWebhook(helpdeskFixture("zendesk-event-priority-changed")),
    ).toEqual([]);
    expect(parseZendeskWebhook({ hello: "world" })).toBeNull();
  });
});

describe("HubSpot adapter", () => {
  const config = {
    portalId: "48807704",
    accessToken: "pat-na1-123",
    clientSecret: "hs-client-secret",
  };

  it("associates the ticket with the contact found by email", async () => {
    const http = fakeHelpdeskHttp([
      {
        method: "POST",
        url: "https://api.hubapi.com/crm/v3/objects/contacts/search",
        fixture: "hubspot-contact-search-found",
      },
      {
        method: "POST",
        url: "https://api.hubapi.com/crm/v3/objects/tickets",
        status: 201,
        fixture: "hubspot-ticket-created",
      },
    ]);
    const adapter = createHubspotEscalationAdapter(config, http);
    const out = await adapter.createHandoff(INPUT);

    expect(out.externalConversationId).toBe("9901234");
    expect(http.requests[0]?.headers.authorization).toBe("Bearer pat-na1-123");
    expect(http.requests[0]?.body).toMatchObject({
      filterGroups: [
        {
          filters: [
            {
              propertyName: "email",
              operator: "EQ",
              value: "sara@example.com",
            },
          ],
        },
      ],
    });
    expect(http.requests[1]?.body).toEqual({
      properties: {
        subject: "Chat handoff from Sara",
        content: buildHandoffTranscript(INPUT),
        hs_pipeline: "0",
        hs_pipeline_stage: "1",
      },
      associations: [
        {
          to: { id: "512" },
          types: [
            { associationCategory: "HUBSPOT_DEFINED", associationTypeId: 16 },
          ],
        },
      ],
    });
  });

  it("creates a missing contact, and none without an email", async () => {
    const http = fakeHelpdeskHttp([
      {
        method: "POST",
        url: "https://api.hubapi.com/crm/v3/objects/contacts/search",
        fixture: "hubspot-contact-search-empty",
      },
      {
        method: "POST",
        url: "https://api.hubapi.com/crm/v3/objects/contacts",
        status: 201,
        fixture: "hubspot-contact-created",
      },
      {
        method: "POST",
        url: "https://api.hubapi.com/crm/v3/objects/tickets",
        status: 201,
        fixture: "hubspot-ticket-created",
      },
    ]);
    const adapter = createHubspotEscalationAdapter(config, http);
    await adapter.createHandoff(INPUT);
    expect(http.requests[1]?.body).toEqual({
      properties: { email: "sara@example.com", firstname: "Sara" },
    });
    expect(http.requests[2]?.body).toMatchObject({
      associations: [{ to: { id: "601" } }],
    });

    const anonymous = fakeHelpdeskHttp([
      {
        method: "POST",
        url: "https://api.hubapi.com/crm/v3/objects/tickets",
        status: 201,
        fixture: "hubspot-ticket-created",
      },
    ]);
    await createHubspotEscalationAdapter(config, anonymous).createHandoff(
      ANONYMOUS,
    );
    expect(anonymous.requests).toHaveLength(1);
    expect(anonymous.requests[0]?.body).toMatchObject({ associations: [] });
  });

  it("adds a visitor follow-up as a note on the ticket", async () => {
    const http = fakeHelpdeskHttp([
      {
        method: "POST",
        url: "https://api.hubapi.com/crm/v3/objects/notes",
        status: 201,
        fixture: "hubspot-note-created",
      },
    ]);
    const adapter = createHubspotEscalationAdapter(config, {
      ...http,
      now: () => Date.parse("2025-01-15T06:20:00Z"),
    });
    await adapter.sendMessage("ws_524", "9901234", "Any news?");
    expect(http.requests[0]?.body).toEqual({
      properties: {
        hs_note_body: "Customer wrote (via the AI assistant chat):\nAny news?",
        hs_timestamp: "2025-01-15T06:20:00.000Z",
      },
      associations: [
        {
          to: { id: "9901234" },
          types: [
            { associationCategory: "HUBSPOT_DEFINED", associationTypeId: 228 },
          ],
        },
      ],
    });
  });

  it("verifies HubSpot's own v3 signature example", () => {
    // The worked example from HubSpot's request-validation docs.
    const uri = "https://webhook.site/335453f5-94b3-49d9-b684-a55354d4b8df";
    const body =
      '[{"eventId":531833541,"subscriptionId":3923621,"portalId":48807704,"appId":16111050,"occurredAt":1752613920733,"subscriptionType":"contact.creation","attemptNumber":0,"objectId":138017612137,"changeFlag":"CREATED","changeSource":"CRM_UI","sourceId":"userId:76023669"}]';
    const timestamp = "1752613922216";
    const adapter = createHubspotEscalationAdapter(
      {
        ...config,
        clientSecret: "cfc68c0b-4b4e-4ef8-b764-95350e4ea479",
        webhookUrls: ["https://other.invalid/hook", uri],
      },
      { now: () => 1752613922216 + 60_000 },
    );
    expect(
      adapter.verifyWebhookSignature(
        "gbj1XPRvUt0noT7i7fXfTzOD4sLzQmf0VT28ZYq0EYg=",
        body,
        timestamp,
      ),
    ).toBe(true);
    // Stale (older than five minutes) or for another URI: refused.
    const stale = createHubspotEscalationAdapter(
      {
        ...config,
        clientSecret: "cfc68c0b-4b4e-4ef8-b764-95350e4ea479",
        webhookUrls: [uri],
      },
      { now: () => 1752613922216 + 6 * 60_000 },
    );
    expect(
      stale.verifyWebhookSignature(
        "gbj1XPRvUt0noT7i7fXfTzOD4sLzQmf0VT28ZYq0EYg=",
        body,
        timestamp,
      ),
    ).toBe(false);
    const elsewhere = createHubspotEscalationAdapter(
      {
        ...config,
        clientSecret: "cfc68c0b-4b4e-4ef8-b764-95350e4ea479",
        webhookUrls: ["https://other.invalid/hook"],
      },
      { now: () => 1752613922216 },
    );
    expect(
      elsewhere.verifyWebhookSignature(
        "gbj1XPRvUt0noT7i7fXfTzOD4sLzQmf0VT28ZYq0EYg=",
        body,
        timestamp,
      ),
    ).toBe(false);
  });

  it("parses a closed ticket of its own portal only", () => {
    const events = helpdeskFixture("hubspot-webhook-ticket-closed");
    expect(parseHubspotWebhook(events, "48807704")).toEqual([
      {
        deliveryId: "48807704:1830044182",
        ticketId: "9901234",
        type: "resolved",
      },
    ]);
    expect(parseHubspotWebhook(events, "11111111")).toEqual([]);
    expect(
      parseHubspotWebhook(
        [
          {
            eventId: 1,
            portalId: 48807704,
            objectId: 9901234,
            subscriptionType: "ticket.propertyChange",
            propertyName: "closed_date",
            propertyValue: "1736922648105",
          },
        ],
        "48807704",
      ),
    ).toEqual([
      { deliveryId: "48807704:1", ticketId: "9901234", type: "resolved" },
    ]);
    expect(parseHubspotWebhook({ not: "an array" }, "48807704")).toBeNull();
  });
});

describe("Freshdesk adapter", () => {
  const config = {
    domain: "acme",
    apiKey: "fd-api-key",
    webhookSecret: "fd-shared-secret-0123456789abcdef",
  };

  it("opens a chat ticket from the visitor with the transcript as HTML", async () => {
    const http = fakeHelpdeskHttp([
      {
        method: "POST",
        url: "https://acme.freshdesk.com/api/v2/tickets",
        status: 201,
        fixture: "freshdesk-ticket-created",
      },
    ]);
    const adapter = createFreshdeskEscalationAdapter(config, http);
    const out = await adapter.createHandoff(INPUT);

    expect(out.externalConversationId).toBe("4512");
    expect(http.requests[0]?.headers.authorization).toBe(basic("fd-api-key:X"));
    const body = http.requests[0]?.body as Record<string, unknown>;
    expect(body).toMatchObject({
      subject: "Chat handoff from Sara",
      email: "sara@example.com",
      name: "Sara",
      status: 2,
      priority: 1,
      source: 7,
    });
    expect(body.description).toContain("Sara &lt;sara@example.com&gt;");
    expect(body.description).toContain("Customer: Where is my refund?<br>");
  });

  it("identifies an anonymous visitor by a workspace-scoped external id", async () => {
    const http = fakeHelpdeskHttp([
      {
        method: "POST",
        url: "https://acme.freshdesk.com/api/v2/tickets",
        status: 201,
        fixture: "freshdesk-ticket-created",
      },
    ]);
    await createFreshdeskEscalationAdapter(config, http).createHandoff(
      ANONYMOUS,
    );
    expect(http.requests[0]?.body).toMatchObject({
      unique_external_id: "ws_524:vis_2",
      name: "Website visitor",
    });
    expect(http.requests[0]?.body).not.toHaveProperty("email");
  });

  it("adds a visitor follow-up as a private note", async () => {
    const http = fakeHelpdeskHttp([
      {
        method: "POST",
        url: "https://acme.freshdesk.com/api/v2/tickets/4512/notes",
        status: 201,
        fixture: "freshdesk-note-created",
      },
    ]);
    await createFreshdeskEscalationAdapter(config, http).sendMessage(
      "ws_524",
      "4512",
      "Any <news>?",
    );
    expect(http.requests[0]?.body).toEqual({
      body: "Customer wrote (via the AI assistant chat):<br>Any &lt;news&gt;?",
      private: true,
    });
  });

  it("accepts only the shared secret header", () => {
    const adapter = createFreshdeskEscalationAdapter(config);
    expect(adapter.verifyWebhookSignature(config.webhookSecret, "{}")).toBe(
      true,
    );
    expect(adapter.verifyWebhookSignature("wrong", "{}")).toBe(false);
    expect(adapter.verifyWebhookSignature("", "{}")).toBe(false);
    const unset = createFreshdeskEscalationAdapter({
      ...config,
      webhookSecret: undefined,
    });
    expect(unset.verifyWebhookSignature("", "{}")).toBe(false);
  });

  it("parses the rule payloads", () => {
    const reply = helpdeskFixtureText("freshdesk-webhook-reply");
    const [event] = parseFreshdeskWebhook(JSON.parse(reply), reply) ?? [];
    expect(event).toMatchObject({
      ticketId: "4512",
      type: "agent_reply",
      body: "Hi Sara,\nyour refund is on its way & should arrive in 3 days.",
    });
    expect(event?.deliveryId).toMatch(/^4512:[0-9a-f]{64}$/);

    const status = helpdeskFixtureText("freshdesk-webhook-status-resolved");
    expect(parseFreshdeskWebhook(JSON.parse(status), status)).toMatchObject([
      { ticketId: "4512", type: "resolved" },
    ]);
    expect(
      parseFreshdeskWebhook(
        { event: "status", ticket_id: 1, status: "Open" },
        "{}",
      ),
    ).toEqual([]);
    expect(parseFreshdeskWebhook({ ticket_id: 1 }, "{}")).toBeNull();
  });
});
