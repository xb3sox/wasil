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
 * - Disconnects (the dashboard, an uninstall, a shop redact) take the
 *   shop's lock too, and act only on the owner they find under it.
 *
 * Every path takes the shop's lock first, then the connection row, then the
 * vault rows, so none of them can deadlock another.
 */
import { and, eq, like, ne, sql } from "@workspace/db";
import { shopifyConnection, workspaceSecret } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

import { recordAuditEvent } from "../../audit/service";
import {
  decryptWorkspaceSecret,
  encryptWorkspaceSecret,
  INTEGRATION_SECRET_PREFIX,
} from "../../tools/secrets-vault";
import {
  isShopifyAppInstalled,
  revokeShopifyAccess,
  SHOPIFY_ACCESS_TOKEN_SECRET,
  SHOPIFY_SHOP_DOMAIN_SECRET,
} from "./service";

import type { AuditTx, RecordAuditEventInput } from "../../audit/service";
import type { SafeHttpDeps } from "../../core/safe-http";

/** Every vault row the Shopify integration owns for a workspace. */
const SHOPIFY_SECRET_PATTERN = `${INTEGRATION_SECRET_PREFIX}shopify:%`;

/** Who disconnected a workspace and why, recorded in that workspace. */
type DisconnectAudit = Pick<
  RecordAuditEventInput,
  "actorType" | "actorId" | "ipAddress" | "userAgent" | "diff"
>;

/** How Shopify is reached; tests pass a fake. */
export interface ShopifyHttpDeps {
  safeHttpDeps?: SafeHttpDeps;
}

export interface ConnectShopifyShopInput {
  workspaceId: string;
  userId: string;
  /** Normalized `<store>.myshopify.com`, verified by the OAuth callback. */
  shop: string;
  accessToken: string;
  /**
   * When the owner authorized the app, taken before the OAuth code
   * exchange: a shop webhook Shopify triggered after it is about this
   * install, one triggered at or before it about an earlier one.
   */
  authorizedAt: Date;
  /** The callback request's client IP and user agent, for the audit event. */
  requestMeta?: { ipAddress: string | null; userAgent: string | null };
}

export interface RemoveShopifyConnectionInput {
  workspaceId: string;
  /** Only while the workspace holds this shop; omitted: whichever it holds. */
  shop?: string;
  /** The removed shop is added to `diff`. */
  audit: DisconnectAudit;
}

/** A shop-level webhook that disconnects the shop's owner. */
export interface DisconnectShopifyShopInput {
  shop: string;
  /** `app/uninstalled` or `shop/redact`. */
  topic: string;
  /** `X-Shopify-Triggered-At`; null when missing or unreadable. */
  triggeredAt: Date | null;
}

export interface DisconnectShopifyWorkspaceInput {
  workspaceId: string;
  /** Who disconnected it; `isRevoked` is added to the audit event. */
  audit: Omit<DisconnectAudit, "diff">;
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
      const removed = await removeShopifyConnection(tx, {
        workspaceId: holder.workspaceId,
        shop: input.shop,
        // No actor or request details: they belong to another workspace.
        audit: { actorType: "system", diff: { reason: "connected_elsewhere" } },
      });
      if (removed !== null) disconnected += 1;
    }

    await tx
      .insert(shopifyConnection)
      .values({
        workspaceId: input.workspaceId,
        shop: input.shop,
        authorizedAt: input.authorizedAt,
      })
      .onConflictDoUpdate({
        target: shopifyConnection.workspaceId,
        set: {
          shop: input.shop,
          authorizedAt: input.authorizedAt,
          updatedAt: new Date(),
        },
      });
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
 * for order events in flight. Returns the shop removed; null, with no audit
 * event, when it holds no shop, or not `input.shop` (moved to another shop
 * meanwhile). Without `input.shop`, vault rows are deleted even when it
 * holds no shop.
 */
export async function removeShopifyConnection(
  tx: AuditTx,
  input: RemoveShopifyConnectionInput,
): Promise<string | null> {
  const shop = await deleteShopifyConnection(tx, input.workspaceId, input.shop);
  if (shop !== null) {
    await recordDisconnected(tx, input.workspaceId, shop, input.audit);
  }
  return shop;
}

/**
 * The owner's disconnect from the dashboard, in one transaction under the
 * shop's lock: removes the workspace's connection, then revokes its token
 * (which uninstalls the app from the shop) and records whether that worked.
 * Only a connection it removed is revoked: when another workspace took the
 * shop over first, the app stays installed for it. Null when the workspace
 * holds no shop; any `integration:shopify:*` rows it still has (left by a
 * connect from before the owner rows) are cleared, and nothing is revoked:
 * the shop may be another workspace's now.
 */
export async function disconnectShopifyWorkspace(
  input: DisconnectShopifyWorkspaceInput,
  deps: ShopifyHttpDeps = {},
): Promise<{ shop: string; isRevoked: boolean } | null> {
  return db.transaction(async (tx) => {
    const [held] = await tx
      .select({ shop: shopifyConnection.shop })
      .from(shopifyConnection)
      .where(eq(shopifyConnection.workspaceId, input.workspaceId));
    if (!held) {
      const shop = await removeShopifyConnection(tx, {
        workspaceId: input.workspaceId,
        audit: { ...input.audit, diff: { isRevoked: false } },
      });
      // A connect that landed meanwhile is disconnected, not revoked.
      return shop === null ? null : { shop, isRevoked: false };
    }

    await lockShopifyShop(tx, held.shop, "exclusive");
    const accessToken = await readAccessToken(tx, input.workspaceId);
    const shop = await deleteShopifyConnection(
      tx,
      input.workspaceId,
      held.shop,
    );
    if (shop === null) return null;
    // Best effort: the connection is removed even if Shopify is down; the
    // owner can still uninstall the app from the Shopify admin.
    const isRevoked =
      accessToken !== null &&
      (await revokeShopifyAccess({ shop, accessToken }, deps).catch(
        () => false,
      ));
    await recordDisconnected(tx, input.workspaceId, shop, {
      ...input.audit,
      diff: { isRevoked },
    });
    return { shop, isRevoked };
  });
}

/**
 * Disconnects whichever workspace holds the shop, for a shop-level webhook
 * (an uninstall or a shop redact). Returns that workspace; null when none
 * does (so retries are no-ops), or when the webhook is not about the
 * owner's install:
 * - triggered at or before the owner's authorization: a late delivery for
 *   an earlier install (e.g. the uninstall a disconnect queued, arriving
 *   after a reconnect, by this workspace or another);
 * - `shop/redact` (sent 48 hours after an uninstall) while the app still
 *   answers for the owner's token: the shop installed it again meanwhile.
 */
export async function disconnectShopifyShopOwner(
  input: DisconnectShopifyShopInput,
  deps: ShopifyHttpDeps = {},
): Promise<string | null> {
  return db.transaction(async (tx) => {
    await lockShopifyShop(tx, input.shop, "exclusive");
    const [owner] = await tx
      .select({
        workspaceId: shopifyConnection.workspaceId,
        authorizedAt: shopifyConnection.authorizedAt,
      })
      .from(shopifyConnection)
      .where(eq(shopifyConnection.shop, input.shop))
      .for("update");
    if (!owner) return null;
    if (
      input.triggeredAt &&
      input.triggeredAt.getTime() <= owner.authorizedAt.getTime()
    ) {
      return null;
    }
    if (
      input.topic === "shop/redact" &&
      (await isInstalledFor(tx, owner.workspaceId, input.shop, deps))
    ) {
      return null;
    }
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
 * The shop's transaction lock: exclusive for a connect or a disconnect,
 * shared for an order event. Those of one shop that change its owner run one
 * at a time; events do not block each other.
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

/**
 * Deletes the workspace's owner row (only while it holds `shop`, when
 * given), then its vault rows. Returns the shop removed. Without `shop`, the
 * vault rows go even when there is no owner row: a connect from before the
 * owner rows existed (a rolling deploy) left only those.
 */
async function deleteShopifyConnection(
  tx: AuditTx,
  workspaceId: string,
  shop?: string,
): Promise<string | null> {
  const [removed] = await tx
    .delete(shopifyConnection)
    .where(
      and(
        eq(shopifyConnection.workspaceId, workspaceId),
        shop === undefined ? undefined : eq(shopifyConnection.shop, shop),
      ),
    )
    .returning({ shop: shopifyConnection.shop });
  if (!removed && shop !== undefined) return null;
  await tx
    .delete(workspaceSecret)
    .where(
      and(
        eq(workspaceSecret.workspaceId, workspaceId),
        like(workspaceSecret.name, SHOPIFY_SECRET_PATTERN),
      ),
    );
  return removed?.shop ?? null;
}

async function recordDisconnected(
  tx: AuditTx,
  workspaceId: string,
  shop: string,
  audit: DisconnectAudit,
): Promise<void> {
  await recordAuditEvent(
    {
      workspaceId,
      action: "integration.shopify_disconnected",
      resourceType: "integration",
      resourceId: shop,
      ...audit,
      diff: { shop, ...audit.diff },
    },
    tx,
  );
}

/**
 * Whether the app still answers for the workspace's stored token. False
 * when it has none or Shopify cannot be reached: a redact then goes ahead.
 */
async function isInstalledFor(
  tx: AuditTx,
  workspaceId: string,
  shop: string,
  deps: ShopifyHttpDeps,
): Promise<boolean> {
  const accessToken = await readAccessToken(tx, workspaceId);
  if (accessToken === null) return false;
  return isShopifyAppInstalled({ shop, accessToken }, deps).catch(() => false);
}

async function readAccessToken(
  tx: AuditTx,
  workspaceId: string,
): Promise<string | null> {
  const [row] = await tx
    .select({ encryptedValue: workspaceSecret.encryptedValue })
    .from(workspaceSecret)
    .where(
      and(
        eq(workspaceSecret.workspaceId, workspaceId),
        eq(workspaceSecret.name, SHOPIFY_ACCESS_TOKEN_SECRET),
      ),
    );
  return row
    ? decryptWorkspaceSecret(
        workspaceId,
        SHOPIFY_ACCESS_TOKEN_SECRET,
        row.encryptedValue,
      )
    : null;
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
