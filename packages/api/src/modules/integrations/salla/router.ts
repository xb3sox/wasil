import { Hono } from "hono";
import * as z from "zod";

import { and, eq, inArray, like, sql } from "@workspace/db";
import { workspaceSecret } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { env } from "../../../env";
import {
  enforceAuth,
  enforceOrganizationPermission,
  validate,
} from "../../../middleware";
import { extractRequestAuditMeta, recordAuditEvent } from "../../audit/service";
import {
  decryptWorkspaceSecret,
  encryptWorkspaceSecret,
} from "../../tools/secrets-vault";
import {
  buildSallaInstallUrl,
  createSallaState,
  exchangeSallaCode,
  fetchSallaMerchantId,
  lookupSallaOrder,
  refreshSallaTokens,
  SALLA_ACCESS_TOKEN_SECRET,
  SALLA_MERCHANT_ID_SECRET,
  SALLA_REFRESH_MARGIN_MS,
  SALLA_REFRESH_TOKEN_SECRET,
  SALLA_SECRET_PREFIX,
  SALLA_TOKEN_EXPIRES_AT_SECRET,
  sallaMerchantMarker,
  verifySallaState,
  verifySallaWebhookSignature,
} from "./service";

import type { AuditTx } from "../../audit/service";
import type { SallaTokens } from "./service";

const CALLBACK_PATH = "/api/integrations/salla/callback";

const orderLookupSchema = z.object({
  orderNumber: z
    .string()
    .trim()
    .regex(/^#?[0-9]{1,20}$/, "Invalid order number"),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()-]{9,20}$/, "Invalid phone number"),
});

const callbackQuerySchema = z.object({
  code: z.string().min(1).max(2048),
  state: z.string().min(1).max(2048),
});

const webhookSchema = z
  .object({
    event: z.string(),
    merchant: z.union([z.number(), z.string()]),
    created_at: z.string().optional(),
  })
  .loose();

/** Epoch ms of a Salla event's `created_at`, or null when absent or unreadable. */
function parseSallaEventTime(raw: string | undefined): number | null {
  if (!raw) return null;
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? null : parsed;
}

interface SallaAppConfig {
  clientId: string;
  clientSecret: string;
  baseUrl: string;
}

function getSallaConfig(): SallaAppConfig {
  if (!env.SALLA_CLIENT_ID || !env.SALLA_CLIENT_SECRET || !env.URL) {
    throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
      code: "salla.unconfigured",
      message: "Salla app credentials are not configured",
    });
  }
  return {
    clientId: env.SALLA_CLIENT_ID,
    clientSecret: env.SALLA_CLIENT_SECRET,
    baseUrl: env.URL.replace(/\/+$/, ""),
  };
}

async function upsertSecret(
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

async function storeTokens(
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
async function lockWorkspaceTokens(tx: AuditTx, workspaceId: string) {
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

/** Whether the workspace has a Salla connection (no decryption). */
export async function isSallaConnected(workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: workspaceSecret.id })
    .from(workspaceSecret)
    .where(
      and(
        eq(workspaceSecret.workspaceId, workspaceId),
        eq(workspaceSecret.name, SALLA_ACCESS_TOKEN_SECRET),
      ),
    )
    .limit(1);
  return Boolean(row);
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
    const config = getSallaConfig();
    const tokens = await refreshSallaTokens({
      refreshToken: locked.refreshToken,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
    });
    await storeTokens(tx, workspaceId, tokens);
    return tokens.accessToken;
  });
}

async function deleteSallaSecrets(tx: AuditTx, workspaceId: string) {
  await tx.delete(workspaceSecret).where(
    and(
      eq(workspaceSecret.workspaceId, workspaceId),
      // The prefix holds no LIKE wildcards (`_`, `%`).
      like(workspaceSecret.name, `${SALLA_SECRET_PREFIX}%`),
    ),
  );
}

/**
 * Public Salla endpoints under /api/integrations/salla:
 * - GET /callback: OAuth redirect (signed-in user who started the install)
 * - POST /webhook: Salla app events, verified by signature
 */
export const sallaPublicRouter = new Hono()
  .get(
    "/callback",
    enforceAuth,
    (c, next) => {
      const config = getSallaConfig();
      const parsed = callbackQuerySchema.safeParse(c.req.query());
      if (!parsed.success) {
        throw new HttpException(HttpStatusCode.BAD_REQUEST, {
          code: "salla.invalid_callback",
          message: "Salla callback is missing code or state",
        });
      }
      const state = verifySallaState(parsed.data.state, config.clientSecret);
      return enforceOrganizationPermission({
        organizationId: state.workspaceId,
        permissions: { agent: ["tools"] },
      })(c, next);
    },
    async (c) => {
      const config = getSallaConfig();
      const { code, state: rawState } = callbackQuerySchema.parse(
        c.req.query(),
      );
      const state = verifySallaState(rawState, config.clientSecret);
      const userId = c.var.user.id;
      if (state.userId !== userId) {
        throw new HttpException(HttpStatusCode.FORBIDDEN, {
          code: "salla.invalid_state",
          message: "Salla OAuth was started by a different user",
        });
      }

      const tokens = await exchangeSallaCode({
        code,
        redirectUri: `${config.baseUrl}${CALLBACK_PATH}`,
        clientId: config.clientId,
        clientSecret: config.clientSecret,
      });
      const merchantId = await fetchSallaMerchantId(tokens.accessToken);

      await db.transaction(async (tx) => {
        await lockWorkspaceTokens(tx, state.workspaceId);
        // A reconnect to another store must not leave the old marker behind.
        await deleteSallaSecrets(tx, state.workspaceId);
        await storeTokens(tx, state.workspaceId, tokens, userId);
        await upsertSecret(tx, {
          workspaceId: state.workspaceId,
          name: SALLA_MERCHANT_ID_SECRET,
          value: merchantId,
          userId,
        });
        await upsertSecret(tx, {
          workspaceId: state.workspaceId,
          name: sallaMerchantMarker(merchantId),
          value: merchantId,
          userId,
        });
        await recordAuditEvent(
          {
            workspaceId: state.workspaceId,
            actorType: "user",
            actorId: userId,
            action: "integration.salla_connected",
            resourceType: "integration",
            resourceId: merchantId,
            ...extractRequestAuditMeta(c),
            diff: { merchantId },
          },
          tx,
        );
      });

      return c.redirect(`${config.baseUrl}/dashboard?salla=connected`, 302);
    },
  )
  .post("/webhook", async (c) => {
    if (!env.SALLA_WEBHOOK_SECRET) {
      throw new HttpException(HttpStatusCode.SERVICE_UNAVAILABLE, {
        code: "salla.unconfigured",
        message: "Salla webhook secret is not configured",
      });
    }
    const rawBody = await c.req.text();
    if (
      !verifySallaWebhookSignature(
        rawBody,
        c.req.header("x-salla-signature"),
        env.SALLA_WEBHOOK_SECRET,
      )
    ) {
      throw new HttpException(HttpStatusCode.UNAUTHORIZED, {
        code: "salla.invalid_signature",
        message: "Salla webhook signature is invalid",
      });
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      payload = null;
    }
    const parsed = webhookSchema.safeParse(payload);
    if (!parsed.success) {
      throw new HttpException(HttpStatusCode.BAD_REQUEST, {
        code: "salla.invalid_payload",
        message: "Salla webhook payload is invalid",
      });
    }

    // Only uninstall is acted on in this version; other events are
    // acknowledged so Salla does not retry them.
    if (parsed.data.event !== "app.uninstalled") {
      return c.json({ ok: true });
    }

    const merchantId = String(parsed.data.merchant);
    const eventAt = parseSallaEventTime(parsed.data.created_at);
    const owners = await db
      .select({
        workspaceId: workspaceSecret.workspaceId,
        connectedAt: workspaceSecret.createdAt,
      })
      .from(workspaceSecret)
      .where(eq(workspaceSecret.name, sallaMerchantMarker(merchantId)));

    for (const { workspaceId, connectedAt } of owners) {
      // The marker is re-created on every (re)connect, so an uninstall that
      // happened before it is a late or replayed delivery for an old install.
      if (eventAt !== null && eventAt <= connectedAt.getTime()) {
        continue;
      }
      await db.transaction(async (tx) => {
        await lockWorkspaceTokens(tx, workspaceId);
        await deleteSallaSecrets(tx, workspaceId);
        await recordAuditEvent(
          {
            workspaceId,
            actorType: "webhook",
            action: "integration.salla_uninstalled",
            resourceType: "integration",
            resourceId: merchantId,
            diff: { merchantId },
          },
          tx,
        );
      });
    }
    return c.json({ ok: true });
  });

/** Workspace-scoped Salla endpoints: /organizations/:id/integrations/salla */
export const sallaRouter = new Hono()
  .use(enforceAuth)
  .use((c, next) =>
    enforceOrganizationPermission({
      organizationId: c.req.param("id"),
      permissions: { agent: ["tools"] },
    })(c, next),
  )
  .post("/install", (c) => {
    const config = getSallaConfig();
    const state = createSallaState(
      { workspaceId: c.req.param("id") ?? "", userId: c.var.user.id },
      config.clientSecret,
    );
    const url = buildSallaInstallUrl({
      clientId: config.clientId,
      redirectUri: `${config.baseUrl}${CALLBACK_PATH}`,
      state,
    });
    return c.json({ url });
  })
  .post("/orders/lookup", validate("json", orderLookupSchema), async (c) => {
    const workspaceId = c.req.param("id") ?? "";
    const body = c.req.valid("json");
    const accessToken = await getSallaAccessToken(workspaceId);
    const order = await lookupSallaOrder({
      accessToken,
      orderNumber: body.orderNumber,
      phone: body.phone,
    });
    if (!order) {
      throw new HttpException(HttpStatusCode.NOT_FOUND, {
        code: "salla.order_not_found",
        message: "No matching order was found",
      });
    }
    return c.json({ order });
  })
  .delete("/", async (c) => {
    const workspaceId = c.req.param("id") ?? "";
    await db.transaction(async (tx) => {
      await lockWorkspaceTokens(tx, workspaceId);
      await deleteSallaSecrets(tx, workspaceId);
      await recordAuditEvent(
        {
          workspaceId,
          actorType: "user",
          actorId: c.var.user.id,
          action: "integration.salla_disconnected",
          resourceType: "integration",
          resourceId: workspaceId,
          ...extractRequestAuditMeta(c),
        },
        tx,
      );
    });
    return c.json({ ok: true });
  });
