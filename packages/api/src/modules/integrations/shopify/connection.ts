/**
 * A Shopify shop is connected to at most one workspace (#577). The owner is
 * the shop's `shopify_connection` row (unique per shop and per workspace);
 * the token and shop domain stay in the vault (`integration:shopify:*`).
 *
 * - Connect: the newest authorization takes over. Under the shop's lock,
 *   every other workspace holding the shop is disconnected, with an audit
 *   event (`connected_elsewhere`) in that workspace.
 * - Order events: the owner row is read FOR SHARE in the transaction that
 *   stores the event, so a disconnect waits for an event in flight, and an
 *   event after a disconnect finds no owner and stores nothing.
 */
import { and, eq, like, ne, sql } from "@workspace/db";
import { shopifyConnection, workspaceSecret } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { recordAuditEvent } from "../../audit/service";
import {
  encryptWorkspaceSecret,
  INTEGRATION_SECRET_PREFIX,
} from "../../tools/secrets-vault";
import {
  SHOPIFY_ACCESS_TOKEN_SECRET,
  SHOPIFY_SHOP_DOMAIN_SECRET,
} from "./service";

import type { AuditTx, RecordAuditEventInput } from "../../audit/service";

/** Every vault row the Shopify integration owns for a workspace. */
const SHOPIFY_SECRET_PATTERN = `${INTEGRATION_SECRET_PREFIX}shopify:%`;

export interface ConnectShopifyShopInput {
  workspaceId: string;
  userId: string;
  /** Normalized `<store>.myshopify.com`, verified by the OAuth callback. */
  shop: string;
  accessToken: string;
  /** The callback request's client IP and user agent, for the audit event. */
  requestMeta?: { ipAddress: string | null; userAgent: string | null };
}

export interface RemoveShopifyConnectionInput {
  workspaceId: string;
  /** Only while the workspace holds this shop; omitted: whichever it holds. */
  shop?: string;
  /**
   * Who disconnected it and why, recorded in that workspace. The removed
   * shop is added to `diff`.
   */
  audit: Pick<
    RecordAuditEventInput,
    "actorType" | "actorId" | "ipAddress" | "userAgent" | "diff"
  >;
}

/** A shop-level webhook that disconnects the shop's owner. */
export interface DisconnectShopifyShopInput {
  shop: string;
  /** `app/uninstalled` or `shop/redact`. */
  topic: string;
}

/**
 * Stores the workspace's Shopify connection. The newest authorization takes
 * over: every other workspace holding the shop is disconnected. A workspace
 * that connects another shop gives up its previous one. Returns how many
 * workspaces were disconnected.
 */
export async function connectShopifyShop(
  input: ConnectShopifyShopInput,
): Promise<{ disconnected: number }> {
  return db.transaction(async (tx) => {
    await lockShopifyShop(tx, input.shop, "exclusive");
    const holders = await tx
      .select({ workspaceId: shopifyConnection.workspaceId })
      .from(shopifyConnection)
      .where(
        and(
          eq(shopifyConnection.shop, input.shop),
          ne(shopifyConnection.workspaceId, input.workspaceId),
        ),
      );
    let disconnected = 0;
    for (const holder of holders) {
      const isRemoved = await removeShopifyConnection(tx, {
        workspaceId: holder.workspaceId,
        shop: input.shop,
        // No actor or request details: they belong to another workspace.
        audit: { actorType: "system", diff: { reason: "connected_elsewhere" } },
      });
      if (isRemoved) disconnected += 1;
    }

    await upsertSecret(tx, {
      workspaceId: input.workspaceId,
      name: SHOPIFY_ACCESS_TOKEN_SECRET,
      value: input.accessToken,
      userId: input.userId,
    });
    await upsertSecret(tx, {
      workspaceId: input.workspaceId,
      name: SHOPIFY_SHOP_DOMAIN_SECRET,
      value: input.shop,
      userId: input.userId,
    });
    await tx
      .insert(shopifyConnection)
      .values({ workspaceId: input.workspaceId, shop: input.shop })
      .onConflictDoUpdate({
        target: shopifyConnection.workspaceId,
        set: { shop: input.shop, updatedAt: new Date() },
      });
    await recordAuditEvent(
      {
        workspaceId: input.workspaceId,
        actorType: "user",
        actorId: input.userId,
        action: "integration.shopify_connected",
        resourceType: "integration",
        resourceId: input.shop,
        ...input.requestMeta,
        diff: { shop: input.shop },
      },
      tx,
    );
    return { disconnected };
  });
}

/**
 * Disconnects the workspace in the caller's transaction: its owner row and
 * every `integration:shopify:*` vault row are deleted, and
 * `integration.shopify_disconnected` is recorded in that workspace. Waits
 * for order events in flight. False, with no audit event, when it holds no
 * shop, or not `input.shop` (moved to another shop meanwhile).
 */
export async function removeShopifyConnection(
  tx: AuditTx,
  input: RemoveShopifyConnectionInput,
): Promise<boolean> {
  const [removed] = await tx
    .delete(shopifyConnection)
    .where(
      and(
        eq(shopifyConnection.workspaceId, input.workspaceId),
        input.shop === undefined
          ? undefined
          : eq(shopifyConnection.shop, input.shop),
      ),
    )
    .returning({ shop: shopifyConnection.shop });
  if (!removed) return false;
  await tx
    .delete(workspaceSecret)
    .where(
      and(
        eq(workspaceSecret.workspaceId, input.workspaceId),
        like(workspaceSecret.name, SHOPIFY_SECRET_PATTERN),
      ),
    );
  await recordAuditEvent(
    {
      workspaceId: input.workspaceId,
      action: "integration.shopify_disconnected",
      resourceType: "integration",
      resourceId: removed.shop,
      ...input.audit,
      diff: { shop: removed.shop, ...input.audit.diff },
    },
    tx,
  );
  return true;
}

/**
 * Disconnects whichever workspace holds the shop (an uninstall or a shop
 * redact). Returns that workspace; null when none does, so retries are
 * no-ops.
 */
export async function disconnectShopifyShopOwner(
  input: DisconnectShopifyShopInput,
): Promise<string | null> {
  return db.transaction(async (tx) => {
    const [owner] = await tx
      .select({ workspaceId: shopifyConnection.workspaceId })
      .from(shopifyConnection)
      .where(eq(shopifyConnection.shop, input.shop))
      .for("update");
    if (!owner) return null;
    await removeShopifyConnection(tx, {
      workspaceId: owner.workspaceId,
      shop: input.shop,
      audit: { actorType: "system", diff: { topic: input.topic } },
    });
    return owner.workspaceId;
  });
}

/**
 * Runs `deliver` for the workspace connected to the shop, in one transaction
 * that holds its owner row (FOR SHARE) until `deliver`'s writes commit.
 * Returns that workspace; null, with nothing run, when none holds the shop.
 */
export async function withShopifyShopOwner(
  shop: string,
  deliver: (tx: AuditTx, workspaceId: string) => Promise<unknown>,
): Promise<string | null> {
  return db.transaction(async (tx) => {
    // Waits for a connect of the shop in progress, then reads its result:
    // an event during a takeover goes to the new owner.
    await lockShopifyShop(tx, shop, "shared");
    const [owner] = await tx
      .select({ workspaceId: shopifyConnection.workspaceId })
      .from(shopifyConnection)
      .where(eq(shopifyConnection.shop, shop))
      .for("share");
    if (!owner) return null;
    await deliver(tx, owner.workspaceId);
    return owner.workspaceId;
  });
}

/**
 * The shop's transaction lock: exclusive for a connect, shared for an order
 * event. Connects of one shop run one at a time; events do not block each
 * other.
 */
async function lockShopifyShop(
  tx: AuditTx,
  shop: string,
  mode: "exclusive" | "shared",
): Promise<void> {
  const key = `shopify-shop:${shop}`;
  await tx.execute(
    mode === "exclusive"
      ? sql`select pg_advisory_xact_lock(hashtext(${key}))`
      : sql`select pg_advisory_xact_lock_shared(hashtext(${key}))`,
  );
}

async function upsertSecret(
  tx: AuditTx,
  input: { workspaceId: string; name: string; value: string; userId: string },
): Promise<void> {
  const encryptedValue = encryptWorkspaceSecret(
    input.workspaceId,
    input.name,
    input.value,
  );
  await tx
    .insert(workspaceSecret)
    .values({
      workspaceId: input.workspaceId,
      name: input.name,
      encryptedValue,
      keyVersion: 1,
      createdBy: input.userId,
    })
    .onConflictDoUpdate({
      target: [workspaceSecret.workspaceId, workspaceSecret.name],
      set: {
        encryptedValue,
        keyVersion: sql`${workspaceSecret.keyVersion} + 1`,
      },
    });
}
