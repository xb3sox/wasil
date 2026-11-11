import { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { handleApiError, parseBody, jsonOk } from "@/lib/server/http";
import { requireAuth } from "@/lib/server/guard";
import { toChannelDTO } from "@/lib/server/serialize";
import { audit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { encryptField, sha256Field } from "@/lib/server/crypto";

const schema = z.object({
  phone: z.string().regex(/^\+?\d{8,20}$/, "رقم واتساب غير صالح — مثال: +9665xxxxxxxx"),
  displayName: z.string().max(120).optional(),
});

/**
 * WhatsApp Cloud API connection (spec §11).
 *
 * LIVE STATUS: requires Meta app review + WABA + phone number ID + permanent token.
 * Without those credentials we persist a PENDING connection in SANDBOX mode with
 * a signed local verify token so the webhook route can be exercised end-to-end.
 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth("ADMIN");
    const data = await parseBody(req, schema);

    const existing = await db.channelConnection.findFirst({
      where: { orgId: ctx.orgId, channelType: "WHATSAPP" },
    });
    const verifyToken = randomBytes(16).toString("hex"); // cryptographically strong, not Math.random()
    // NOTE: the raw token deliberately stays OUT of the config JSON — config
    // is client-visible via the channels list (toChannelDTO), so a plaintext
    // copy there would defeat encryption at rest. The token lives encrypted in
    // the verifyToken column, its SHA-256 (indexed) in verifyTokenHash for the
    // webhook handshake lookup, and the raw value is returned EXACTLY once in
    // this response for pasting into the Meta app configuration.
    const config = JSON.stringify({
      phone: data.phone,
      displayName: data.displayName ?? null,
      wabaId: null,
      phoneNumberId: null,
      // live credentials pending — recorded as explicitly missing external blockers
      missingCredentials: ["META_APP_ID", "META_APP_SECRET", "WHATSAPP_BUSINESS_ACCOUNT_ID", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_PERMANENT_TOKEN"],
    });

    let channel;
    if (existing) {
      channel = await db.channelConnection.update({
        where: { id: existing.id },
        data: {
          config,
          verifyToken: encryptField(verifyToken),
          verifyTokenHash: sha256Field(verifyToken),
          phoneNumberId: null,
          status: "PENDING",
          displayName: data.displayName ?? null,
          sandbox: true,
        },
      });
    } else {
      try {
        channel = await db.channelConnection.create({
          data: {
            orgId: ctx.orgId,
            channelType: "WHATSAPP",
            status: "PENDING",
            sandbox: true,
            displayName: data.displayName ?? null,
            config,
            verifyToken: encryptField(verifyToken),
            verifyTokenHash: sha256Field(verifyToken),
            phoneNumberId: null,
          },
        });
      } catch (err) {
        // Audit r2 (DB-6): @@unique([orgId, channelType]) arbitrates a
        // double-submit — the loser rotates the winner's row instead of 500ing.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          const winner = await db.channelConnection.findFirst({ where: { orgId: ctx.orgId, channelType: "WHATSAPP" } });
          if (!winner) throw err;
          channel = await db.channelConnection.update({
            where: { id: winner.id },
            data: {
              config,
              verifyToken: encryptField(verifyToken),
              verifyTokenHash: sha256Field(verifyToken),
              phoneNumberId: null,
              status: "PENDING",
              displayName: data.displayName ?? null,
              sandbox: true,
            },
          });
        } else {
          throw err;
        }
      }
    }
    await audit({ orgId: ctx.orgId, actorRef: ctx.userName, action: AUDIT_ACTIONS.CHANNEL_CONNECT, resourceRef: channel.id, metadata: { channel: "WHATSAPP", sandbox: true } });
    return jsonOk({ ...toChannelDTO(channel), verifyToken }, { status: 201 });
  } catch (e) {
    return handleApiError(e);
  }
}
