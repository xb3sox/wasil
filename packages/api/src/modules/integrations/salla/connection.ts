import { and, eq, inArray, like, sql } from "@workspace/db";
import {
  dataSource,
  sallaStoreEvent,
  workspaceSecret,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { env } from "../../../env";
import {
  decryptWorkspaceSecret,
  encryptWorkspaceSecret,
} from "../../tools/secrets-vault";
import {
  refreshSallaTokens,
  SALLA_ACCESS_TOKEN_SECRET,
  SALLA_REFRESH_MARGIN_MS,
  SALLA_REFRESH_TOKEN_SECRET,
  SALLA_SECRET_PREFIX,
  SALLA_SOURCE_INTEGRATION,
  SALLA_TOKEN_EXPIRES_AT_SECRET,
  sallaMerchantMarker,
} from "./service";

import type { AuditTx } from "../../audit/service";
import type { SallaTokens } from "./service";

/**
 * A workspace's Salla connection, kept in the secrets vault: the token pair,
 * the merchant id and the merchant marker webhooks are routed by.
 */

export interface SallaClientCredentials {
  clientId: string;
  clientSecret: string;
}

export interface SallaAppConfig extends SallaClientCredentials {
  baseUrl: string;
}

const unconfigured = () =>
  new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
    code: "salla.unconfigured",
    message: "Salla app credentials are not configured",
  });

/** Whether the Salla app credentials are set (the dashboard card says so). */
export function isSallaConfigured(): boolean {
  return Boolean(env.SALLA_CLIENT_ID && env.SALLA_CLIENT_SECRET && env.URL);
}

/** What a token refresh needs (the worker has no public URL). */
export function getSallaClientCredentials(): SallaClientCredentials {
  if (!env.SALLA_CLIENT_ID || !env.SALLA_CLIENT_SECRET) throw unconfigured();
  return {
    clientId: env.SALLA_CLIENT_ID,
    clientSecret: env.SALLA_CLIENT_SECRET,
  };
}

/** What an install needs: the credentials and the callback's base URL. */
export function getSallaConfig(): SallaAppConfig {
  const credentials = getSallaClientCredentials();
  if (!env.URL) throw unconfigured();
  return { ...credentials, baseUrl: env.URL.replace(/\/+$/, "") };
}

export async function upsertSecret(
  tx: AuditTx,
  input: { workspaceId: string; name: string; value: string; userId?: string },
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

export async function storeTokens(
  tx: AuditTx,
  workspaceId: string,
  tokens: SallaTokens,
  userId?: string,
): Promise<void> {
  const values: [string, string][] = [
    [SALLA_ACCESS_TOKEN_SECRET, tokens.accessToken],
    [SALLA_REFRESH_TOKEN_SECRET, tokens.refreshToken],
    [SALLA_TOKEN_EXPIRES_AT_SECRET, String(tokens.expiresAt)],
  ];
  for (const [name, value] of values) {
    await upsertSecret(tx, { workspaceId, name, value, userId });
  }
}

/** Serialises Salla token refreshes of one workspace (refresh tokens are single-use). */
export async function lockWorkspaceTokens(tx: AuditTx, workspaceId: string) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`salla:${workspaceId}`}))`,
  );
}

/**
 * A valid access token for the workspace, refreshed under a per-workspace
 * lock when it expires within the margin. The new pair is committed in the
 * same transaction, so no two requests ever spend the same refresh token.
 */
async function readTokens(
  executor: Pick<AuditTx, "select">,
  workspaceId: string,
): Promise<{ accessToken: string; refreshToken: string; expiresAt: number }> {
  const rows = await executor
    .select()
    .from(workspaceSecret)
    .where(
      and(
        eq(workspaceSecret.workspaceId, workspaceId),
        inArray(workspaceSecret.name, [
          SALLA_ACCESS_TOKEN_SECRET,
          SALLA_REFRESH_TOKEN_SECRET,
          SALLA_TOKEN_EXPIRES_AT_SECRET,
        ]),
      ),
    );
  const values = new Map(
    rows.map((row) => [
      row.name,
      decryptWorkspaceSecret(row.workspaceId, row.name, row.encryptedValue),
    ]),
  );
  const accessToken = values.get(SALLA_ACCESS_TOKEN_SECRET);
  const refreshToken = values.get(SALLA_REFRESH_TOKEN_SECRET);
  if (!accessToken || !refreshToken) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "salla.not_connected",
      message: "Salla is not connected for this workspace",
    });
  }
  return {
    accessToken,
    refreshToken,
    expiresAt: Number(values.get(SALLA_TOKEN_EXPIRES_AT_SECRET) ?? 0),
  };
}

/** When the workspace connected Salla (no decryption), or null. */
export async function sallaConnectedAt(
  workspaceId: string,
): Promise<Date | null> {
  const [row] = await db
    .select({ createdAt: workspaceSecret.createdAt })
    .from(workspaceSecret)
    .where(
      and(
        eq(workspaceSecret.workspaceId, workspaceId),
        eq(workspaceSecret.name, SALLA_ACCESS_TOKEN_SECRET),
      ),
    )
    .limit(1);
  return row?.createdAt ?? null;
}

/** Whether the workspace has a Salla connection (no decryption). */
export async function isSallaConnected(workspaceId: string): Promise<boolean> {
  return (await sallaConnectedAt(workspaceId)) !== null;
}

const isFresh = (expiresAt: number) =>
  expiresAt - Date.now() > SALLA_REFRESH_MARGIN_MS;

/**
 * A valid access token for the workspace. Fresh tokens are read without a
 * lock; an expiring one is refreshed under a per-workspace lock and re-read
 * after locking, so only one request ever spends the single-use refresh token
 * and the new pair is stored in the same transaction.
 */
export async function getSallaAccessToken(
  workspaceId: string,
): Promise<string> {
  const current = await readTokens(db, workspaceId);
  if (isFresh(current.expiresAt)) {
    return current.accessToken;
  }

  return db.transaction(async (tx) => {
    await lockWorkspaceTokens(tx, workspaceId);
    const locked = await readTokens(tx, workspaceId);
    if (isFresh(locked.expiresAt)) {
      return locked.accessToken;
    }
    const tokens = await refreshSallaTokens({
      refreshToken: locked.refreshToken,
      ...getSallaClientCredentials(),
    });
    await storeTokens(tx, workspaceId, tokens);
    return tokens.accessToken;
  });
}

export async function deleteSallaSecrets(tx: AuditTx, workspaceId: string) {
  await tx.delete(workspaceSecret).where(
    and(
      eq(workspaceSecret.workspaceId, workspaceId),
      // The prefix holds no LIKE wildcards (`_`, `%`).
      like(workspaceSecret.name, `${SALLA_SECRET_PREFIX}%`),
    ),
  );
}

/** The workspace's knowledge sources synced from Salla. */
export const sallaSourceCondition = (workspaceId: string) =>
  and(
    eq(dataSource.workspaceId, workspaceId),
    sql`${dataSource.metadata}->>'integration' = ${SALLA_SOURCE_INTEGRATION}`,
  );

/**
 * Whether the workspace is connected to a store other than `merchantId`
 * (by its merchant marker), whose catalog and events must not stay behind.
 */
export async function isConnectedToOtherStore(
  tx: AuditTx,
  workspaceId: string,
  merchantId: string,
): Promise<boolean> {
  const markers = await tx
    .select({ name: workspaceSecret.name })
    .from(workspaceSecret)
    .where(
      and(
        eq(workspaceSecret.workspaceId, workspaceId),
        // The marker prefix holds no LIKE wildcards (`_`, `%`).
        like(workspaceSecret.name, `${sallaMerchantMarker("")}%`),
      ),
    );
  const current = sallaMerchantMarker(merchantId);
  return markers.some((row) => row.name !== current);
}

export interface RemovedSallaData {
  sources: number;
  events: number;
}

/**
 * Ends the workspace's Salla connection: its vault rows, the knowledge
 * sources synced from the store (chunks and jobs cascade) and the stored
 * store events. Synced sources have no stored files. Runs inside the
 * caller's transaction, under the token lock.
 */
export async function removeSallaConnection(
  tx: AuditTx,
  workspaceId: string,
): Promise<RemovedSallaData> {
  await lockWorkspaceTokens(tx, workspaceId);
  await deleteSallaSecrets(tx, workspaceId);
  const sources = await tx
    .delete(dataSource)
    .where(sallaSourceCondition(workspaceId))
    .returning({ id: dataSource.id });
  const events = await tx
    .delete(sallaStoreEvent)
    .where(eq(sallaStoreEvent.workspaceId, workspaceId))
    .returning({ id: sallaStoreEvent.id });
  return { sources: sources.length, events: events.length };
}
