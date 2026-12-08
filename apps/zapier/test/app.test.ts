/**
 * Issue #495: the Zapier app, run offline against recorded Wasil API
 * fixtures. `fetch` is stubbed to fail, so neither Wasil production nor
 * Zapier can be reached from CI.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { sampleWebhookEvent } from "@workspace/api/webhook-events";

import app from "../index.js";
import { createReplayZ, fixtures } from "./replay";

import type { Action, Bundle } from "../src/types";

const KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]*$/;

function bundle(overrides: Partial<Bundle> = {}): Bundle {
  return {
    authData: { apiKey: fixtures.apiKey },
    inputData: {},
    ...overrides,
  };
}

function run(bundleData: Bundle) {
  return createReplayZ(bundleData, app.beforeRequest);
}

function trigger(key: string): Action {
  const found = app.triggers[key];
  if (!found) throw new Error(`No trigger ${key}`);
  return found;
}

function create(key: string): Action {
  const found = app.creates[key];
  if (!found) throw new Error(`No create ${key}`);
  return found;
}

const HOOK_TRIGGERS = {
  new_conversation: "conversation.created",
  new_lead: "lead.created",
  conversation_handed_off: "conversation.handed_off",
  conversation_resolved: "conversation.resolved",
} as const;

describe("Wasil Zapier app (issue #495)", () => {
  beforeAll(() => {
    vi.stubGlobal("fetch", () => {
      throw new Error("Network is off in tests");
    });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("has valid keys, labels and samples", () => {
    const actions = [
      ...Object.entries(app.triggers),
      ...Object.entries(app.creates),
    ];
    for (const [key, action] of actions) {
      expect(action.key).toBe(key);
      expect(key).toMatch(KEY_PATTERN);
      expect(action.noun).toBeTruthy();
      expect(action.display.label).toBeTruthy();
      expect(action.display.description.length).toBeGreaterThan(10);
      expect(action.operation.sample).toBeTypeOf("object");
    }
    expect(Object.keys(app.triggers)).toEqual(
      expect.arrayContaining(Object.keys(HOOK_TRIGGERS)),
    );
    expect(Object.keys(app.creates)).toEqual([
      "send_message",
      "add_knowledge_text",
    ]);
  });

  it("tests the API key and names the connection after the workspace", async () => {
    const data = bundle();
    const z = run(data);
    const me = await app.authentication.test(z, data);
    expect(me).toMatchObject({ workspace: { name: "Acme Store" } });
    // Zapier hands the test result to the label as `inputData`.
    expect(
      app.authentication.connectionLabel(
        z,
        bundle({ inputData: me as Record<string, unknown> }),
      ),
    ).toBe("Acme Store");
    expect(app.authentication.connectionLabel(z, bundle())).toBe("Wasil");
    expect(z.sent[0]?.headers?.Authorization).toBe(`Bearer ${fixtures.apiKey}`);
  });

  it("subscribes and unsubscribes a REST hook", async () => {
    const operation = trigger("new_lead").operation;
    const subscribeBundle = bundle({
      targetUrl: "https://hooks.zapier.com/hooks/standard/1/abc",
    });
    const subscribed = await operation.performSubscribe?.(
      run(subscribeBundle),
      subscribeBundle,
    );
    expect(subscribed).toMatchObject({ id: "hook_fixture" });

    const unsubscribeBundle = bundle({
      subscribeData: subscribed as { id: string },
    });
    const z = run(unsubscribeBundle);
    await expect(
      operation.performUnsubscribe?.(z, unsubscribeBundle),
    ).resolves.toEqual({ deleted: true });
    expect(z.sent[0]?.method).toBe("DELETE");

    // Removed in Wasil already: turning the Zap off still works.
    const goneBundle = bundle({ subscribeData: { id: "hook_gone" } });
    await expect(
      operation.performUnsubscribe?.(run(goneBundle), goneBundle),
    ).resolves.toEqual({ deleted: false });
  });

  it("turns a delivered event into one flat item", async () => {
    const delivered = {
      id: "evt_123",
      type: "lead.created",
      createdAt: "2026-12-08T10:00:00.000Z",
      workspaceId: "ws_fixture",
      data: { leadId: "lead_1", email: "sara@example.com" },
    };
    const data = bundle({ cleanedRequest: delivered });
    await expect(
      trigger("new_lead").operation.perform(run(data), data),
    ).resolves.toEqual([
      {
        id: "evt_123",
        event: "lead.created",
        createdAt: "2026-12-08T10:00:00.000Z",
        workspaceId: "ws_fixture",
        leadId: "lead_1",
        email: "sara@example.com",
      },
    ]);
    const bad = bundle({ cleanedRequest: { hello: "world" } });
    await expect(
      trigger("new_lead").operation.perform(run(bad), bad),
    ).rejects.toThrow(/not a webhook event/);
  });

  it.each(Object.entries(HOOK_TRIGGERS))(
    "%s lists a sample for %s, matching the API and its static sample",
    async (key, event) => {
      const operation = trigger(key).operation;
      const data = bundle();
      const items = (await operation.performList?.(run(data), data)) as Record<
        string,
        unknown
      >[];
      expect(items).toHaveLength(1);
      expect(items[0]?.event).toBe(event);
      // Same keys as the static sample Zapier shows offline.
      expect(Object.keys(items[0] ?? {}).sort()).toEqual(
        Object.keys(operation.sample).sort(),
      );

      // The recording is what the API serves today.
      const recorded = fixtures.interactions.find(
        (i) =>
          i.request.path === "/api/v1/hooks/sample" &&
          i.request.query?.event === event,
      );
      expect(recorded?.response.body).toEqual([sampleWebhookEvent(event)]);
    },
  );

  it("lists agents for the dropdown", async () => {
    const data = bundle();
    await expect(
      trigger("agent_list").operation.perform(run(data), data),
    ).resolves.toEqual([
      { id: "agt_fixture", name: "Support", status: "active" },
    ]);
    expect(trigger("agent_list").display.hidden).toBe(true);
  });

  it("sends a message and returns the answer", async () => {
    const data = bundle({
      inputData: {
        agentId: "agt_fixture",
        message: "When do you open?",
        language: "en",
      },
    });
    await expect(
      create("send_message").operation.perform(run(data), data),
    ).resolves.toMatchObject({ answer: "We open at 9." });
  });

  it("adds text to knowledge and surfaces API errors", async () => {
    const data = bundle({
      inputData: {
        agentId: "agt_fixture",
        name: "Opening hours",
        text: "We open at 9 and close at 5.",
      },
    });
    await expect(
      create("add_knowledge_text").operation.perform(run(data), data),
    ).resolves.toEqual({
      sourceId: "src_fixture",
      jobId: "job_fixture",
      status: "queued",
    });

    const refused = bundle({
      inputData: { agentId: "agt_fixture", name: "Too much", text: "x" },
    });
    await expect(
      create("add_knowledge_text").operation.perform(run(refused), refused),
    ).rejects.toThrow(/403.*api\.forbidden/);
  });
});
