/**
 * Pre-chat form (issue #56): per-agent, off by default. The visitor gives
 * only the fields the owner enabled, sent with the first message of a new
 * conversation; they land on the conversation's contact (name, email) and
 * lead (name, phone, email), the records the inbox and leads list show.
 */
import * as z from "zod";

import { and, eq } from "@workspace/db";
import { conversation } from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { toAsciiDigits } from "../chat/directives";
import { captureLeadFromDirective } from "../leads/service";

import type { AgentPreChatForm, PreChatFieldKey } from "@workspace/db/schema";

export const PRE_CHAT_FIELDS = ["name", "email", "phone"] as const;

const fieldSettingSchema = z.object({
  enabled: z.boolean(),
  required: z.boolean(),
});

/** The owner's setting, as the agent PATCH accepts it. */
export const agentPreChatFormSchema = z.object({
  enabled: z.boolean(),
  fields: z.object({
    name: fieldSettingSchema,
    email: fieldSettingSchema,
    phone: fieldSettingSchema,
  }),
});

/** What the visitor sends with the first message; validated against the setting. */
export const preChatSubmissionSchema = z
  .object({
    name: z.string().max(200).optional(),
    email: z.string().max(320).optional(),
    phone: z.string().max(40).optional(),
  })
  .optional();

export type PreChatSubmission = z.infer<typeof preChatSubmissionSchema>;

export interface PublicPreChatForm {
  fields: { key: PreChatFieldKey; required: boolean }[];
}

/** The enabled fields, in display order; null when the form is off. */
export function publicPreChatForm(
  setting: AgentPreChatForm | null | undefined,
): PublicPreChatForm | null {
  if (!setting?.enabled) return null;
  const fields = PRE_CHAT_FIELDS.filter(
    (key) => setting.fields[key]?.enabled,
  ).map((key) => ({ key, required: setting.fields[key].required }));
  return fields.length > 0 ? { fields } : null;
}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/;

export function normalizeVisitorEmail(raw: string): string | null {
  const value = raw.trim().toLowerCase();
  return value.length <= 254 && EMAIL_RE.test(value) ? value : null;
}

/**
 * E.164 (`+` and 8 to 15 digits, `00` accepted for `+`), or a Saudi mobile
 * in local form (05XXXXXXXX, 5XXXXXXXX, 9665XXXXXXXX), stored as +9665...
 * Arabic-Indic digits and common separators are accepted.
 */
export function normalizeVisitorPhone(raw: string): string | null {
  const compact = toAsciiDigits(raw.trim()).replace(/[\s\-().]/g, "");
  const saudi = /^(?:\+?966|00966|0)?(5\d{8})$/.exec(compact);
  if (saudi) return `+966${saudi[1]}`;
  const intl = /^(?:\+|00)([1-9]\d{7,14})$/.exec(compact);
  return intl ? `+${intl[1]}` : null;
}

export interface PreChatDetails {
  name?: string;
  email?: string;
  phone?: string;
}

function invalid(field: PreChatFieldKey, reason: "required" | "invalid") {
  return new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
    code: `widget.prechat_${reason}`,
    message: field,
  });
}

/**
 * The visitor's details for a NEW conversation: only enabled fields are
 * kept (others are dropped, never stored), required ones must be present,
 * email and phone must be valid. Null when the form is off or empty.
 */
export function parsePreChatSubmission(
  setting: AgentPreChatForm | null | undefined,
  submission: PreChatSubmission,
): PreChatDetails | null {
  const form = publicPreChatForm(setting);
  if (!form) return null;
  const details: PreChatDetails = {};
  for (const { key, required } of form.fields) {
    const raw = submission?.[key]?.trim() ?? "";
    if (!raw) {
      if (required) throw invalid(key, "required");
      continue;
    }
    if (key === "name") {
      details.name = raw.slice(0, 120);
    } else if (key === "email") {
      const email = normalizeVisitorEmail(raw);
      if (!email) throw invalid(key, "invalid");
      details.email = email;
    } else {
      const phone = normalizeVisitorPhone(raw);
      if (!phone) throw invalid(key, "invalid");
      details.phone = phone;
    }
  }
  return details.name || details.email || details.phone ? details : null;
}

/**
 * Stores the details on the conversation's contact and lead. Runs after the
 * turn created the conversation; a failure is logged, never thrown, so the
 * visitor's reply still streams.
 */
export async function savePreChatDetails(input: {
  workspaceId: string;
  agentId: string;
  conversationId: string;
  details: PreChatDetails;
}): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      const [conv] = await tx
        .select({
          visitorId: conversation.visitorId,
          channel: conversation.channel,
        })
        .from(conversation)
        .where(
          and(
            eq(conversation.id, input.conversationId),
            eq(conversation.workspaceId, input.workspaceId),
            eq(conversation.agentId, input.agentId),
          ),
        )
        .limit(1);
      if (!conv) return;
      await captureLeadFromDirective(tx, {
        workspaceId: input.workspaceId,
        agentId: input.agentId,
        conversationId: input.conversationId,
        visitorId: conv.visitorId,
        channel: conv.channel,
        lead: input.details,
        capturedBy: "pre_chat",
      });
    });
  } catch (error) {
    logger.warn({ error }, "Pre-chat details could not be stored");
  }
}
