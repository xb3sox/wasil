import * as z from "zod";

import { and, desc, eq, inArray } from "@workspace/db";
import {
  chatwootMapping,
  conversation,
  helpdeskConnection,
  helpdeskTicket,
  message,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { logger } from "@workspace/shared/logger";

import {
  decryptWorkspaceSecret,
  encryptWorkspaceSecret,
} from "../tools/secrets-vault";
import { createDefaultEscalationProvider } from "./builtin-adapter";
import { createFreshdeskEscalationAdapter } from "./freshdesk-adapter";
import { createHubspotEscalationAdapter } from "./hubspot-adapter";
import { createZendeskEscalationAdapter } from "./zendesk-adapter";

import type { IEscalationProvider } from "../core/contracts";
import type { HelpdeskAdapterOptions } from "./helpdesk-common";
import type {
  HelpdeskProvider,
  SelectHelpdeskConnection,
} from "@workspace/db/schema";

/**
 * Per-workspace helpdesk handoffs (issue #524). A workspace with an enabled
 * helpdesk connection hands off to it; every other workspace keeps the
 * deployment's env-based Chatwoot inbox or the built-in inbox.
 */

export const HELPDESK_PROVIDERS = [
  "zendesk",
  "hubspot",
  "freshdesk",
] as const satisfies readonly HelpdeskProvider[];

const credentialsSchema = z.object({
  apiToken: z.string().min(1),
  /** Zendesk only: the agent the API token belongs to. */
  email: z.string().optional(),
  webhookSecret: z.string().optional(),
});

export type HelpdeskCredentials = z.infer<typeof credentialsSchema>;

/** Vault AAD name: binds the envelope to this workspace + connection. */
function credentialsSecretName(connectionId: string): string {
  return `helpdesk:${connectionId}`;
}

export function encryptHelpdeskCredentials(
  workspaceId: string,
  connectionId: string,
  credentials: HelpdeskCredentials,
): string {
  return encryptWorkspaceSecret(
    workspaceId,
    credentialsSecretName(connectionId),
    JSON.stringify(credentialsSchema.parse(credentials)),
  );
}

export function decryptHelpdeskCredentials(
  row: Pick<
    SelectHelpdeskConnection,
    "id" | "workspaceId" | "credentialsEncrypted"
  >,
): HelpdeskCredentials {
  return credentialsSchema.parse(
    JSON.parse(
      decryptWorkspaceSecret(
        row.workspaceId,
        credentialsSecretName(row.id),
        row.credentialsEncrypted,
      ),
    ),
  );
}

const SUBDOMAIN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const HUB_ID = /^\d{1,20}$/;
const VENDOR_HOST: Record<HelpdeskProvider, string | null> = {
  zendesk: ".zendesk.com",
  freshdesk: ".freshdesk.com",
  hubspot: null,
};

/**
 * The account id as stored: a bare subdomain (Zendesk, Freshdesk) or a Hub
 * ID (HubSpot). A pasted URL (`https://acme.zendesk.com/agent`) is reduced
 * to its subdomain. Null when it is not a valid id: API hosts are built
 * from it, so it can never name another host.
 */
export function normalizeHelpdeskAccountId(
  provider: HelpdeskProvider,
  raw: string,
): string | null {
  const value = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/?#].*$/, "");
  if (provider === "hubspot") return HUB_ID.test(value) ? value : null;
  const suffix = VENDOR_HOST[provider];
  const subdomain =
    suffix && value.endsWith(suffix) ? value.slice(0, -suffix.length) : value;
  return SUBDOMAIN.test(subdomain) ? subdomain : null;
}

export interface HelpdeskProviderOptions extends HelpdeskAdapterOptions {
  /** HubSpot signs the request URI: the URLs it may have called. */
  webhookUrls?: readonly string[];
}

/** The vendor adapter for one connection (no persistence). */
export function createHelpdeskAdapter(
  row: Pick<SelectHelpdeskConnection, "provider" | "accountId">,
  credentials: HelpdeskCredentials,
  options: HelpdeskProviderOptions = {},
): IEscalationProvider {
  switch (row.provider) {
    case "zendesk":
      return createZendeskEscalationAdapter(
        {
          subdomain: row.accountId,
          email: credentials.email ?? "",
          apiToken: credentials.apiToken,
          webhookSecret: credentials.webhookSecret,
        },
        options,
      );
    case "hubspot":
      return createHubspotEscalationAdapter(
        {
          portalId: row.accountId,
          accessToken: credentials.apiToken,
          clientSecret: credentials.webhookSecret,
          webhookUrls: options.webhookUrls,
        },
        options,
      );
    case "freshdesk":
      return createFreshdeskEscalationAdapter(
        {
          domain: row.accountId,
          apiKey: credentials.apiToken,
          webhookSecret: credentials.webhookSecret,
        },
        options,
      );
  }
}

const TRANSCRIPT_SENDERS = ["visitor", "agent", "human"] as const;
const TRANSCRIPT_LIMIT = 50;

/** The conversation's latest visitor-visible messages, oldest first. */
async function loadTranscript(workspaceId: string, conversationId: string) {
  const rows = await db
    .select({
      role: message.senderType,
      content: message.content,
      timestamp: message.createdAt,
    })
    .from(message)
    .innerJoin(conversation, eq(conversation.id, message.conversationId))
    .where(
      and(
        eq(message.conversationId, conversationId),
        eq(conversation.workspaceId, workspaceId),
        inArray(message.senderType, [...TRANSCRIPT_SENDERS]),
      ),
    )
    .orderBy(desc(message.createdAt), desc(message.id))
    .limit(TRANSCRIPT_LIMIT);
  return rows.reverse();
}

/**
 * Maps the conversation to its new ticket. Any Chatwoot mapping is dropped
 * in the same transaction, so visitor messages and webhooks follow the
 * newest handoff only.
 */
async function recordHelpdeskTicket(input: {
  workspaceId: string;
  connectionId: string;
  conversationId: string;
  externalTicketId: string;
}): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .delete(chatwootMapping)
      .where(
        and(
          eq(chatwootMapping.workspaceId, input.workspaceId),
          eq(chatwootMapping.conversationId, input.conversationId),
        ),
      );
    await tx
      .insert(helpdeskTicket)
      .values(input)
      .onConflictDoUpdate({
        target: [helpdeskTicket.conversationId],
        set: {
          connectionId: input.connectionId,
          externalTicketId: input.externalTicketId,
        },
      });
  });
}

/**
 * The workspace's helpdesk as an escalation provider: the handoff ticket
 * carries the full recent transcript (not only the last few messages) and
 * is mapped to the conversation once created.
 */
export function createWorkspaceHelpdeskProvider(
  row: SelectHelpdeskConnection,
  options: HelpdeskProviderOptions = {},
): IEscalationProvider {
  const adapter = createHelpdeskAdapter(
    row,
    decryptHelpdeskCredentials(row),
    options,
  );
  return {
    ...adapter,
    kind: "helpdesk",
    async createHandoff(input) {
      if (input.workspaceId !== row.workspaceId) {
        throw new Error("Helpdesk connection belongs to another workspace");
      }
      const transcript = await loadTranscript(
        input.workspaceId,
        input.conversationId,
      );
      const handoff = await adapter.createHandoff({
        ...input,
        recentMessages:
          transcript.length > 0 ? transcript : input.recentMessages,
      });
      await recordHelpdeskTicket({
        workspaceId: row.workspaceId,
        connectionId: row.id,
        conversationId: input.conversationId,
        externalTicketId: handoff.externalConversationId,
      });
      return handoff;
    },
  };
}

export async function findEnabledHelpdeskConnection(
  workspaceId: string,
): Promise<SelectHelpdeskConnection | undefined> {
  const [row] = await db
    .select()
    .from(helpdeskConnection)
    .where(
      and(
        eq(helpdeskConnection.workspaceId, workspaceId),
        eq(helpdeskConnection.enabled, true),
      ),
    )
    .limit(1);
  return row;
}

/**
 * The provider a new handoff of this workspace goes to: its enabled helpdesk,
 * else the deployment default (env Chatwoot or the built-in inbox).
 */
export async function resolveWorkspaceEscalationProvider(
  workspaceId: string,
  availableAgents?: number,
): Promise<IEscalationProvider> {
  const row = await findEnabledHelpdeskConnection(workspaceId);
  const helpdesk = row ? openHelpdeskProvider(row) : undefined;
  return helpdesk ?? createDefaultEscalationProvider(availableAgents);
}

/**
 * The connection's provider, or undefined when its credentials no longer
 * open (e.g. after a vault key rotation): the handoff then goes to the
 * default provider instead of failing, until an admin reconnects.
 */
function openHelpdeskProvider(
  row: SelectHelpdeskConnection,
): IEscalationProvider | undefined {
  try {
    return createWorkspaceHelpdeskProvider(row);
  } catch {
    logger.warn(
      `[helpdesk] credentials of connection ${row.id} cannot be read; using the default provider`,
    );
    return undefined;
  }
}

/**
 * Where a visitor message on a conversation handed off to the workspace's
 * helpdesk is forwarded (a note on its ticket); undefined when the
 * conversation has no ticket on an enabled connection.
 */
export async function findHelpdeskForwardTarget(
  workspaceId: string,
  conversationId: string,
): Promise<
  { adapter: IEscalationProvider; externalConversationId: string } | undefined
> {
  const [found] = await db
    .select({ connection: helpdeskConnection, ticket: helpdeskTicket })
    .from(helpdeskTicket)
    .innerJoin(
      helpdeskConnection,
      eq(helpdeskConnection.id, helpdeskTicket.connectionId),
    )
    .where(
      and(
        eq(helpdeskTicket.workspaceId, workspaceId),
        eq(helpdeskTicket.conversationId, conversationId),
        eq(helpdeskConnection.workspaceId, workspaceId),
        eq(helpdeskConnection.enabled, true),
      ),
    )
    .limit(1);
  const adapter = found ? openHelpdeskProvider(found.connection) : undefined;
  if (!found || !adapter) return undefined;
  return { adapter, externalConversationId: found.ticket.externalTicketId };
}
