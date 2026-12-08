/** @import { Action, Bundle, Z } from "./types" */
import { apiUrl, flattenEvent } from "./client.js";

/**
 * Instant (REST hook) trigger for one Wasil event type. Turning a Zap on
 * subscribes its URL (`POST /api/v1/hooks`); turning it off unsubscribes
 * (`DELETE /api/v1/hooks/:id`). Wasil then POSTs each event as it happens.
 * @param {{ key: string; event: string; noun: string; label: string; description: string; sample: Record<string, unknown> }} spec
 * @returns {Action}
 */
function hookTrigger(spec) {
  return {
    key: spec.key,
    noun: spec.noun,
    display: { label: spec.label, description: spec.description },
    operation: {
      type: "hook",
      /**
       * @param {Z} z
       * @param {Bundle} bundle
       */
      performSubscribe: async (z, bundle) => {
        if (!bundle.targetUrl) throw new Error("Zapier sent no target URL");
        const response = await z.request({
          url: apiUrl("/hooks"),
          method: "POST",
          body: {
            url: bundle.targetUrl,
            events: [spec.event],
            description: `Zapier: ${spec.label}`,
          },
        });
        return response.data;
      },
      /**
       * @param {Z} z
       * @param {Bundle} bundle
       */
      performUnsubscribe: async (z, bundle) => {
        const id = bundle.subscribeData?.id;
        if (!id) return { deleted: false };
        const response = await z.request({
          url: apiUrl(`/hooks/${encodeURIComponent(id)}`),
          method: "DELETE",
          skipThrowForStatus: true,
        });
        // Already removed in Wasil (e.g. deleted in settings): the Zap can
        // still be turned off.
        if (response.status === 404) return { deleted: false };
        if (response.status >= 400) {
          throw new Error(`Wasil refused to unsubscribe (${response.status})`);
        }
        return response.data;
      },
      /**
       * @param {Z} _z
       * @param {Bundle} bundle
       */
      perform: async (_z, bundle) => [flattenEvent(bundle.cleanedRequest)],
      /**
       * A sample while the Zap is built (no real event exists yet).
       * @param {Z} z
       * @param {Bundle} _bundle
       */
      performList: async (z, _bundle) => {
        const response = await z.request({
          url: apiUrl("/hooks/sample"),
          method: "GET",
          params: { event: spec.event },
        });
        const events = Array.isArray(response.data) ? response.data : [];
        return events.map(flattenEvent);
      },
      sample: spec.sample,
    },
  };
}

const conversationSample = {
  id: "evt_sample_conversation",
  event: "conversation.created",
  createdAt: "2026-01-01T09:00:00.000Z",
  workspaceId: "ws_sample",
  conversationId: "conv_sample",
  agentId: "agt_sample",
  channel: "widget",
};

export const newConversation = hookTrigger({
  key: "new_conversation",
  event: "conversation.created",
  noun: "Conversation",
  label: "New Conversation",
  description: "Triggers when a visitor starts a new conversation.",
  sample: conversationSample,
});

export const newLead = hookTrigger({
  key: "new_lead",
  event: "lead.created",
  noun: "Lead",
  label: "New Lead",
  description: "Triggers when an agent captures a new lead.",
  sample: {
    id: "evt_sample_lead",
    event: "lead.created",
    createdAt: "2026-01-01T09:00:00.000Z",
    workspaceId: "ws_sample",
    leadId: "lead_sample",
    agentId: "agt_sample",
    conversationId: "conv_sample",
    name: "Sara Ahmed",
    email: "sara@example.com",
    phone: "+966500000000",
    company: null,
    interest: "Pricing",
    source: "widget",
  },
});

export const conversationHandedOff = hookTrigger({
  key: "conversation_handed_off",
  event: "conversation.handed_off",
  noun: "Conversation",
  label: "Conversation Handed Off",
  description:
    "Triggers when a conversation is handed from the AI to your team.",
  sample: {
    ...conversationSample,
    id: "evt_sample_handed_off",
    event: "conversation.handed_off",
    from: "active",
    to: "waiting",
    reason: "The visitor asked for a person",
  },
});

export const conversationResolved = hookTrigger({
  key: "conversation_resolved",
  event: "conversation.resolved",
  noun: "Conversation",
  label: "Conversation Resolved",
  description: "Triggers when a conversation is marked resolved.",
  sample: {
    ...conversationSample,
    id: "evt_sample_resolved",
    event: "conversation.resolved",
    from: "human_handling",
    to: "closed",
    reason: null,
  },
});

/**
 * Hidden polling trigger that fills the "Agent" dropdown of the actions.
 * @type {Action}
 */
export const agentList = {
  key: "agent_list",
  noun: "Agent",
  display: {
    label: "List Agents",
    description: "Lists the workspace's agents for dropdowns.",
    hidden: true,
  },
  operation: {
    /**
     * @param {Z} z
     * @param {Bundle} _bundle
     */
    perform: async (z, _bundle) => {
      const response = await z.request({
        url: apiUrl("/agents"),
        method: "GET",
      });
      const data = /** @type {{ agents?: unknown[] }} */ (response.data);
      return data.agents ?? [];
    },
    sample: { id: "agt_sample", name: "Support agent", status: "active" },
  },
};
