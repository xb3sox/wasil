/**
 * Messenger and Instagram DMs (issue #107), on the WhatsApp pipeline: the
 * same signed-webhook model, 24-hour window and handoff state machine.
 *
 * Connect: an admin picks the answering agent and goes through Meta's OAuth
 * dialog, where they choose the Pages to grant. The callback exchanges the
 * code for a long-lived user token (never stored), reads each granted Page
 * with its token and linked Instagram account, stores the Page token as a
 * vault envelope and subscribes the Page to the app's webhook. A Page
 * connected to another workspace is left alone. Disconnect unsubscribes the
 * Page at Meta, then deletes the row and its token.
 *
 * Inbound: one app-wide webhook, accepted only with a valid
 * `X-Hub-Signature-256` (HMAC-SHA256 of the raw body with the app secret).
 * Each DM is routed ONLY by its entry's Page id (Messenger) or Instagram
 * account id, each unique platform-wide, and stored once: its provider id is
 * `meta:<channel>:<mid>`, unique, so a redelivery stores and answers
 * nothing. Threads are one per (Page, platform, customer) and go through the
 * shared handoff state machine. Outbound replies are pushed by
 * `outbound.ts`, inside Meta's 24-hour window only.
 *
 * Simulator (local and e2e, never production): sandbox Pages are created
 * without Meta, and simulated DMs run the same store-and-answer path.
 */
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";

import { and, desc, eq, gt, ne, or, sql } from "@workspace/db";
import {
  agent,
  contact,
  conversation,
  message,
  metaChannel,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { generateId, HttpException } from "@workspace/shared/utils";

import { checkAndConsumeRateLimits } from "../../abuse/rate-limiter";
import { recordAuditEvent } from "../../audit/service";
import {
  assertAgentInWorkspace,
  executeGroundedChatTurn,
} from "../../chat/service";
import { recordVisitorMessage } from "../../escalation/handoff";
import {
  safeErrorInfo,
  THREAD_CONTINUITY_MS,
  verifyMetaSignature,
} from "../../whatsapp/service";
import { isServiceWindowOpen } from "../../whatsapp/window";
import { getMetaClient } from "./client";
import { getMetaAppConfig, metaRedirectUri } from "./config";
import { deliverPendingMetaReplies } from "./outbound";
import { parseMetaWebhook } from "./parse";
import { decryptPageToken, encryptPageToken, metaThreadKey } from "./secrets";

import type { MetaClient, MetaPage } from "./client";
import type { MetaAppConfig, MetaOAuthState } from "./config";
import type { InboundMetaEvent } from "./parse";
import type { MetaChannelRow, MetaPlatform } from "./secrets";

type RecordedVisitorMessage = Awaited<ReturnType<typeof recordVisitorMessage>>;

const EVENTS_PER_CHANNEL_PER_MINUTE = 600;

export interface MetaActor {
  workspaceId: string;
  userId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

function isUniqueViolation(error: unknown): boolean {
  const code =
    (error as { code?: unknown; cause?: { code?: unknown } } | null)?.cause
      ?.code ?? (error as { code?: unknown } | null)?.code;
  return code === "23505";
}

function auditMeta(actor: MetaActor) {
  return {
    workspaceId: actor.workspaceId,
    actorType: "user" as const,
    actorId: actor.userId,
    resourceType: "meta_channel",
    ipAddress: actor.ipAddress ?? null,
    userAgent: actor.userAgent ?? null,
  };
}

function notFound(): HttpException {
  return new HttpException(HttpStatusCode.NOT_FOUND, {
    code: "error.not_found",
    message: "Page not found",
  });
}

// ---------------------------------------------------------------------------
// Connection management
// ---------------------------------------------------------------------------

/** Never exposes the Page token. */
export function serializeMetaChannel(row: MetaChannelRow) {
  return {
    id: row.id,
    status: row.status,
    agentId: row.agentId,
    pageId: row.pageId,
    pageName: row.pageName,
    instagramAccountId: row.instagramAccountId,
    instagramUsername: row.instagramUsername,
    sandbox: row.sandbox,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function listMetaChannels(workspaceId: string) {
  return db
    .select()
    .from(metaChannel)
    .where(eq(metaChannel.workspaceId, workspaceId))
    .orderBy(desc(metaChannel.createdAt));
}

/** How a finished OAuth connect went, page by page. */
export interface MetaConnectOutcome {
  /** `failed`: Meta refused the code or could not be reached. */
  status: "connected" | "none" | "failed";
  connected: number;
  refreshed: number;
  /** Pages connected to another workspace (left alone). */
  taken: number;
  /** Pages whose webhook subscription Meta refused (nothing kept). */
  failed: number;
}

function graphClient(): MetaClient {
  const client = getMetaClient();
  // Only a sandbox page selects a failure; the Graph client is always one.
  if ("ok" in client) throw new Error("Meta Graph client unavailable");
  return client;
}

async function upsertGrantedPage(
  client: MetaClient,
  actor: MetaActor,
  agentId: string,
  page: MetaPage,
): Promise<"connected" | "refreshed" | "taken" | "failed"> {
  const [existing] = await db
    .select()
    .from(metaChannel)
    .where(eq(metaChannel.pageId, page.id))
    .limit(1);
  if (existing && existing.workspaceId !== actor.workspaceId) return "taken";

  const id = existing?.id ?? generateId();
  // An Instagram account already linked to another Page row stays there:
  // this Page connects for Messenger only.
  const [igElsewhere] = page.instagram
    ? await db
        .select({ id: metaChannel.id })
        .from(metaChannel)
        .where(
          and(
            eq(metaChannel.instagramAccountId, page.instagram.id),
            ne(metaChannel.id, id),
          ),
        )
        .limit(1)
    : [];
  const instagram = igElsewhere ? null : page.instagram;
  const fields = {
    pageName: page.name,
    instagramAccountId: instagram?.id ?? null,
    instagramUsername: instagram?.username ?? null,
    pageTokenEncrypted: encryptPageToken(
      actor.workspaceId,
      id,
      page.accessToken,
    ),
  };
  try {
    if (existing) {
      // A reconnect refreshes the token and Instagram link; the agent stays.
      await db
        .update(metaChannel)
        .set(fields)
        .where(
          and(
            eq(metaChannel.id, id),
            eq(metaChannel.workspaceId, actor.workspaceId),
          ),
        );
    } else {
      await db.insert(metaChannel).values({
        id,
        workspaceId: actor.workspaceId,
        agentId,
        pageId: page.id,
        ...fields,
        status: "pending",
        createdBy: actor.userId,
      });
    }
  } catch (error) {
    // The Page (or its Instagram account) was connected elsewhere meanwhile.
    if (isUniqueViolation(error)) return "taken";
    throw error;
  }

  const subscribed = await client.subscribePage(page.id, page.accessToken);
  if (!subscribed.ok) {
    logger.warn(
      { channelId: id, code: subscribed.code },
      "Meta refused the Page webhook subscription",
    );
    if (!existing) {
      await db.delete(metaChannel).where(eq(metaChannel.id, id));
    }
    return "failed";
  }

  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(metaChannel)
      .set({ status: "connected" })
      .where(
        and(
          eq(metaChannel.id, id),
          eq(metaChannel.workspaceId, actor.workspaceId),
        ),
      )
      .returning();
    if (!row) throw new Error("Meta channel vanished while connecting");
    await recordAuditEvent(
      {
        ...auditMeta(actor),
        action: "meta.page_connected",
        resourceId: row.id,
        diff: {
          agentId: row.agentId,
          pageId: row.pageId,
          pageName: row.pageName,
          instagramAccountId: row.instagramAccountId,
          instagramUsername: row.instagramUsername,
          reconnected: Boolean(existing),
        },
      },
      tx,
    );
  });
  return existing ? "refreshed" : "connected";
}

/**
 * Finishes Meta's OAuth dialog for `state`'s workspace: every Page the
 * owner granted is connected (or refreshed) with the chosen agent. The user
 * token is used here and dropped.
 */
export async function completeMetaOAuth(
  config: MetaAppConfig,
  state: MetaOAuthState,
  input: { code: string; ipAddress?: string | null; userAgent?: string | null },
): Promise<MetaConnectOutcome> {
  const actor: MetaActor = {
    workspaceId: state.workspaceId,
    userId: state.userId,
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
  };
  await assertAgentInWorkspace(actor.workspaceId, state.agentId);
  const outcome: MetaConnectOutcome = {
    status: "failed",
    connected: 0,
    refreshed: 0,
    taken: 0,
    failed: 0,
  };
  const client = graphClient();
  const short = await client.exchangeCode({
    appId: config.appId,
    appSecret: config.appSecret,
    redirectUri: metaRedirectUri(config),
    code: input.code,
  });
  const long = short.ok
    ? await client.extendUserToken({
        appId: config.appId,
        appSecret: config.appSecret,
        accessToken: short.value.accessToken,
      })
    : short;
  const pages = long.ok ? await client.listPages(long.value.accessToken) : long;
  if (!pages.ok) {
    logger.warn({ code: pages.code }, "Meta OAuth could not be completed");
    return outcome;
  }
  if (pages.value.length === 0) return { ...outcome, status: "none" };

  for (const page of pages.value) {
    const result = await upsertGrantedPage(client, actor, state.agentId, page);
    outcome[result] += 1;
  }
  return {
    ...outcome,
    status: outcome.connected + outcome.refreshed > 0 ? "connected" : "none",
  };
}

function randomDigits(length: number): string {
  let digits = "";
  for (let i = 0; i < length; i += 1) digits += String(randomInt(10));
  return digits;
}

/** Simulator: a sandbox Page (and Instagram account) made without Meta. */
export async function connectSimulatedPage(
  actor: MetaActor,
  input: { agentId: string; pageName?: string; withInstagram: boolean },
): Promise<MetaChannelRow> {
  await assertAgentInWorkspace(actor.workspaceId, input.agentId);
  const id = generateId();
  const pageName = input.pageName?.trim() || "Test Page";
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(metaChannel)
      .values({
        id,
        workspaceId: actor.workspaceId,
        agentId: input.agentId,
        // Real ids are numeric too; the 9 prefix keeps these recognisable.
        pageId: `9${randomDigits(15)}`,
        pageName,
        instagramAccountId: input.withInstagram ? `9${randomDigits(16)}` : null,
        instagramUsername: input.withInstagram ? "test.page" : null,
        pageTokenEncrypted: encryptPageToken(
          actor.workspaceId,
          id,
          `sim-${randomBytes(24).toString("base64url")}`,
        ),
        status: "connected",
        sandbox: true,
        createdBy: actor.userId,
      })
      .returning();
    if (!row) throw new Error("Simulated Page could not be created");
    await recordAuditEvent(
      {
        ...auditMeta(actor),
        action: "meta.page_connected",
        resourceId: row.id,
        diff: {
          agentId: row.agentId,
          pageId: row.pageId,
          pageName: row.pageName,
          instagramAccountId: row.instagramAccountId,
          sandbox: true,
        },
      },
      tx,
    );
    return row;
  });
}

/**
 * Disconnects a Page: unsubscribes it from the app's webhook (a revoked
 * token has nothing left to unsubscribe), then deletes the row with the
 * token. The row goes even when Meta cannot be reached; `unsubscribed`
 * says so.
 */
export async function disconnectMetaChannel(
  actor: MetaActor,
  channelId: string,
): Promise<{ unsubscribed: boolean }> {
  const [row] = await db
    .select()
    .from(metaChannel)
    .where(
      and(
        eq(metaChannel.id, channelId),
        eq(metaChannel.workspaceId, actor.workspaceId),
      ),
    )
    .limit(1);
  if (!row) throw notFound();

  const token = decryptPageToken(row);
  const client = getMetaClient(row);
  let unsubscribed = false;
  if (token && !("ok" in client)) {
    const removed = await client.unsubscribePage(row.pageId, token);
    unsubscribed = removed.ok || removed.code === "unauthorized";
  }

  await db.transaction(async (tx) => {
    await tx
      .delete(metaChannel)
      .where(
        and(
          eq(metaChannel.id, row.id),
          eq(metaChannel.workspaceId, actor.workspaceId),
        ),
      );
    await recordAuditEvent(
      {
        ...auditMeta(actor),
        action: "meta.page_disconnected",
        resourceId: row.id,
        diff: {
          pageId: row.pageId,
          pageName: row.pageName,
          instagramAccountId: row.instagramAccountId,
          unsubscribed,
        },
      },
      tx,
    );
  });
  return { unsubscribed };
}

// ---------------------------------------------------------------------------
// Webhook
// ---------------------------------------------------------------------------

/** Meta's GET handshake: the configured verify token, constant-time. */
export function verifyMetaWebhookSubscription(token: string): boolean {
  const expected = getMetaAppConfig()?.verifyToken;
  if (!expected) return false;
  const left = Buffer.from(token, "utf8");
  const right = Buffer.from(expected, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Post-ack work of one stored DM (the AI turn and the push). */
export type MetaTurn = (
  waitUntil: (task: Promise<unknown>) => void,
) => Promise<void>;

export interface MetaWebhookReceipt {
  turns: MetaTurn[];
  /** DMs that could not be stored (Meta should redeliver). */
  failed: number;
}

async function findRoutedChannel(
  platform: MetaPlatform,
  accountId: string,
): Promise<MetaChannelRow | null> {
  const [row] = await db
    .select()
    .from(metaChannel)
    .where(
      and(
        platform === "messenger"
          ? eq(metaChannel.pageId, accountId)
          : eq(metaChannel.instagramAccountId, accountId),
        ne(metaChannel.status, "disabled"),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Verifies, routes and stores one webhook delivery. Unknown accounts are
 * acknowledged and dropped (Meta would otherwise retry them for days).
 */
export async function receiveMetaWebhook(input: {
  rawBody: Buffer;
  signature: string;
  payload: unknown;
}): Promise<MetaWebhookReceipt> {
  const config = getMetaAppConfig();
  if (!config) {
    throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
      code: "meta.not_configured",
      message: "The Meta webhook is not configured",
    });
  }
  if (!verifyMetaSignature(input.rawBody, input.signature, config.appSecret)) {
    throw new HttpException(HttpStatusCode.UNAUTHORIZED, {
      code: "meta.invalid_signature",
      message: "Invalid or missing webhook signature",
    });
  }

  const receipt: MetaWebhookReceipt = { turns: [], failed: 0 };
  const channels = new Map<string, MetaChannelRow | null>();
  const limited = new Set<string>();
  for (const event of parseMetaWebhook(input.payload)) {
    const routeKey = `${event.platform}:${event.accountId}`;
    if (!channels.has(routeKey)) {
      const found = await findRoutedChannel(event.platform, event.accountId);
      if (found) {
        const outcome = await checkAndConsumeRateLimits([
          {
            scope: "workspace",
            key: `meta:webhook:${found.id}`,
            limit: EVENTS_PER_CHANNEL_PER_MINUTE,
            windowMs: 60_000,
          },
        ]);
        if (!outcome.allowed) {
          logger.warn({ channelId: found.id }, "Meta webhook rate limited");
          limited.add(routeKey);
        }
      }
      channels.set(routeKey, found);
    }
    const channel = channels.get(routeKey);
    if (!channel) continue;
    // Not stored now: the non-200 makes Meta redeliver the batch, and the
    // DMs already stored from it still get their turns (a redelivery of
    // them is a no-op).
    if (limited.has(routeKey)) {
      receipt.failed += 1;
      continue;
    }
    try {
      const stored = await storeMetaEvent(channel, event);
      if (stored) {
        receipt.turns.push((waitUntil) =>
          runMetaTurn(channel, stored, waitUntil),
        );
      }
    } catch (error) {
      // Driver errors carry payload values: log the class only.
      logger.error(
        { ...safeErrorInfo(error), channelId: channel.id },
        "Meta DM could not be stored",
      );
      receipt.failed += 1;
    }
  }
  return receipt;
}

// ---------------------------------------------------------------------------
// Inbound
// ---------------------------------------------------------------------------

/** Provider id of a stored DM (unique: a redelivery fails on it). */
export function metaProviderKey(channelId: string, eventKey: string) {
  return `meta:${channelId}:${eventKey}`;
}

async function findOrCreateContact(
  workspaceId: string,
  event: InboundMetaEvent,
): Promise<string> {
  // PSIDs and IGSIDs are scoped to the Page / account that received them.
  const visitorId = `${event.platform === "messenger" ? "fb" : "ig"}:${event.senderId}`;
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`meta-contact:${workspaceId}:${visitorId}`}))`,
    );
    const [found] = await tx
      .select({ id: contact.id })
      .from(contact)
      .where(
        and(
          eq(contact.workspaceId, workspaceId),
          eq(contact.channel, event.platform),
          eq(contact.visitorId, visitorId),
        ),
      )
      .limit(1);
    if (found) return found.id;
    const [created] = await tx
      .insert(contact)
      .values({ workspaceId, visitorId, channel: event.platform })
      .returning({ id: contact.id });
    if (!created) throw new Error("Meta contact could not be created");
    return created.id;
  });
}

/**
 * The customer's thread on this Page and platform: the latest one still
 * open, or closed less than 24h ago (it reopens on ingest); else a new one.
 */
async function findOrCreateConversation(
  channel: MetaChannelRow,
  contactId: string,
  event: InboundMetaEvent,
): Promise<string> {
  const threadKey = metaThreadKey(event.platform, channel.id, event.senderId);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${threadKey}))`);
    const continuityStart = new Date(Date.now() - THREAD_CONTINUITY_MS);
    const [open] = await tx
      .select({ id: conversation.id })
      .from(conversation)
      .where(
        and(
          eq(conversation.workspaceId, channel.workspaceId),
          eq(conversation.contactId, contactId),
          eq(conversation.visitorId, threadKey),
          eq(conversation.agentId, channel.agentId),
          eq(conversation.channel, event.platform),
          or(
            ne(conversation.status, "closed"),
            gt(conversation.lastMessageAt, continuityStart),
          ),
        ),
      )
      // A merged-away thread only when nothing else is left (as WhatsApp).
      .orderBy(
        desc(sql`${conversation.mergedIntoId} is null`),
        desc(conversation.lastMessageAt),
      )
      .limit(1);
    if (open) return open.id;

    const [created] = await tx
      .insert(conversation)
      .values({
        workspaceId: channel.workspaceId,
        agentId: channel.agentId,
        contactId,
        visitorId: threadKey,
        channel: event.platform,
        status: "active",
        handlingMode: "ai",
      })
      .returning({ id: conversation.id });
    if (!created) throw new Error("Meta conversation could not be created");
    return created.id;
  });
}

export interface StoredMetaEvent {
  conversationId: string;
  recorded: RecordedVisitorMessage;
  event: InboundMetaEvent;
}

/** Stores one DM for `channel`'s workspace; null for a redelivery. */
export async function storeMetaEvent(
  channel: MetaChannelRow,
  event: InboundMetaEvent,
): Promise<StoredMetaEvent | null> {
  const providerMessageId = metaProviderKey(channel.id, event.eventKey);
  const [dupe] = await db
    .select({ id: message.id })
    .from(message)
    .where(eq(message.providerMessageId, providerMessageId))
    .limit(1);
  if (dupe) return null;

  const contactId = await findOrCreateContact(channel.workspaceId, event);
  const conversationId = await findOrCreateConversation(
    channel,
    contactId,
    event,
  );
  try {
    const recorded = await recordVisitorMessage({
      workspaceId: channel.workspaceId,
      conversationId,
      content: event.content,
      providerMessageId,
      metadata: {
        channel: event.platform,
        type: event.type,
        // Meta's send time: the 24-hour window counts from it.
        ...(event.sentAt ? { providerSentAt: event.sentAt.toISOString() } : {}),
        meta: {
          ...event.details,
          channelId: channel.id,
          accountId: event.accountId,
          senderId: event.senderId,
        },
      },
    });
    return { conversationId, recorded, event };
  } catch (error) {
    // A concurrent redelivery of the same DM won the unique index.
    if (isUniqueViolation(error)) return null;
    throw error;
  }
}

/**
 * Post-ack work for a stored DM: runs the AI on readable content while
 * Meta's 24-hour window is open (the chat pipeline applies the handoff
 * state), then pushes every pending reply of the conversation.
 */
export async function runMetaTurn(
  channel: MetaChannelRow,
  stored: StoredMetaEvent,
  /** Collects work that outlives the turn (usage writes). */
  waitUntil?: (task: Promise<unknown>) => void,
): Promise<void> {
  const { event } = stored;
  try {
    if (!event.aiText) return;
    // A redelivery that arrives after the window closed is not answered.
    if (!isServiceWindowOpen(event.sentAt ?? new Date())) return;
    const [foundAgent] = await db
      .select()
      .from(agent)
      .where(
        and(
          eq(agent.id, channel.agentId),
          eq(agent.workspaceId, channel.workspaceId),
          eq(agent.status, "active"),
        ),
      )
      .limit(1);
    if (!foundAgent) return;

    const res = await executeGroundedChatTurn({
      foundAgent,
      workspaceId: channel.workspaceId,
      visitorId: "",
      channel: event.platform,
      conversationId: stored.conversationId,
      recordedVisitorMessage: stored.recorded,
      messages: [{ role: "user", content: event.aiText }],
      waitUntil,
    });
    // The reply is stored (`pending`) when the stream completes.
    await res.text();
  } finally {
    await deliverPendingMetaReplies({
      workspaceId: channel.workspaceId,
      conversationId: stored.conversationId,
    }).catch((error: unknown) => {
      logger.error(
        { ...safeErrorInfo(error), channelId: channel.id },
        "Meta replies could not be delivered",
      );
    });
  }
}

/**
 * Simulator: a customer DM to a sandbox Page, through the webhook's parser,
 * store and turn; answers with the stored reply once the turn has run.
 */
export async function simulateMetaMessage(input: {
  workspaceId: string;
  channelId: string;
  platform: MetaPlatform;
  senderId?: string;
  text: string;
}) {
  const [channel] = await db
    .select()
    .from(metaChannel)
    .where(
      and(
        eq(metaChannel.id, input.channelId),
        eq(metaChannel.workspaceId, input.workspaceId),
        eq(metaChannel.sandbox, true),
        ne(metaChannel.status, "disabled"),
      ),
    )
    .limit(1);
  const accountId =
    input.platform === "messenger"
      ? channel?.pageId
      : channel?.instagramAccountId;
  if (!channel || !accountId) throw notFound();

  const [event] = parseMetaWebhook({
    object: input.platform === "messenger" ? "page" : "instagram",
    entry: [
      {
        id: accountId,
        time: Date.now(),
        messaging: [
          {
            sender: { id: input.senderId ?? `8${randomDigits(15)}` },
            recipient: { id: accountId },
            timestamp: Date.now(),
            message: { mid: `m_sim_${generateId()}`, text: input.text },
          },
        ],
      },
    ],
  });
  if (!event) {
    throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
      code: "meta.invalid_message",
      message: "Invalid simulated message",
    });
  }
  const stored = await storeMetaEvent(channel, event);
  if (!stored) throw new Error("Simulated message id collided");
  await runMetaTurn(channel, stored);

  const [reply] = await db
    .select({
      id: message.id,
      content: message.content,
      deliveryStatus: message.deliveryStatus,
    })
    .from(message)
    .where(
      and(
        eq(message.conversationId, stored.conversationId),
        eq(message.senderType, "agent"),
        sql`${message.createdAt} > (select m.created_at from message m where m.id = ${stored.recorded.messageId})`,
      ),
    )
    .orderBy(desc(message.createdAt))
    .limit(1);
  return {
    conversationId: stored.conversationId,
    messageId: stored.recorded.messageId,
    senderId: event.senderId,
    reply: reply ?? null,
  };
}
