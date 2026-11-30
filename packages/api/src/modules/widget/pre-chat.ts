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

// Local part without separators; dot-separated letter/digit labels (IDN
// letters allowed), a letters-only top-level label.
const EMAIL_RE =
  /^(?=[^@]{1,64}@)[^\s@,;:<>()[\]".\\\p{Cc}]+(?:\.[^\s@,;:<>()[\]".\\\p{Cc}]+)*@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+\p{L}{2,63}$/u;

export function normalizeVisitorEmail(raw: string): string | null {
  const value = raw.trim().toLowerCase();
  return value.length <= 254 && EMAIL_RE.test(value) ? value : null;
}

/**
 * E.164 (`+` and 8 to 15 digits, `00` accepted for `+`), or a Saudi number
 * in local form: mobile 05XXXXXXXX / 5XXXXXXXX / 9665XXXXXXXX, landline
 * 01XXXXXXXX (area 11 to 17). Stored as +966... Arabic-Indic digits and
 * common separators are accepted.
 */
export function normalizeVisitorPhone(raw: string): string | null {
  const compact = toAsciiDigits(raw.trim()).replace(/[\s\-().]/g, "");
  const mobile = /^(?:\+?966|00966|0)?(5\d{8})$/.exec(compact);
  if (mobile) return `+966${mobile[1]}`;
  const landline = /^(?:\+?966|00966|0)(1[1-7]\d{7})$/.exec(compact);
  if (landline) return `+966${landline[1]}`;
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
 * The visitor's details: only enabled fields are kept (others are dropped,
 * never stored), email and phone must be valid. For a NEW conversation
 * (`strict`) a required field must be present and a problem is a 422. On a
 * later turn (a retry after a failed save) a problem means "nothing to
 * store", never an error. Null when the form is off or empty.
 */
export function parsePreChatSubmission(
  setting: AgentPreChatForm | null | undefined,
  submission: PreChatSubmission,
  { strict = true }: { strict?: boolean } = {},
): PreChatDetails | null {
  const form = publicPreChatForm(setting);
  if (!form || (!strict && !submission)) return null;
  if (!strict) {
    try {
      return parsePreChatSubmission(setting, submission, { strict: true });
    } catch {
      return null;
    }
  }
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
 * visitor's reply still streams. True once the conversation has its lead
 * (stored now, or already there): clients resend their answers until then,
 * so a failed save is retried on the next turn (`onlyIfNoLead`: a
 * conversation that already has its lead is left alone).
 */
export async function savePreChatDetails(input: {
  workspaceId: string;
  agentId: string;
  conversationId: string;
  details: PreChatDetails;
  onlyIfNoLead?: boolean;
}): Promise<boolean> {
  try {
    return await db.transaction(async (tx) => {
      const [conv] = await tx
        .select({
          visitorId: conversation.visitorId,
          channel: conversation.channel,
          leadCaptured: conversation.leadCaptured,
        })
        .from(conversation)
        .where(
          and(
            eq(conversation.id, input.conversationId),
            eq(conversation.workspaceId, input.workspaceId),
            eq(conversation.agentId, input.agentId),
          ),
        )
        .limit(1)
        .for("update");
      if (!conv) return false;
      if (input.onlyIfNoLead && conv.leadCaptured) return true;
      await captureLeadFromDirective(tx, {
        workspaceId: input.workspaceId,
        agentId: input.agentId,
        conversationId: input.conversationId,
        visitorId: conv.visitorId,
        channel: conv.channel,
        lead: input.details,
        capturedBy: "pre_chat",
      });
      return true;
    });
  } catch (error) {
    logger.warn({ error }, "Pre-chat details could not be stored");
    return false;
  }
}
