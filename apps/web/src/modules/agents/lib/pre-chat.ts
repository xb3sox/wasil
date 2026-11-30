import * as z from "zod";

import { checkVisitorDetails } from "@workspace/shared/visitor-details";

/**
 * Pre-chat form (issue #56): the hosted chat's copy of the rules the server
 * enforces in packages/api widget/pre-chat.ts. The server is the authority;
 * these checks only give the visitor an inline error before sending.
 */
export const PRE_CHAT_KEYS = ["name", "email", "phone"] as const;
export type PreChatKey = (typeof PRE_CHAT_KEYS)[number];

export interface PreChatField {
  key: PreChatKey;
  required: boolean;
}

export type PreChatValues = Partial<Record<PreChatKey, string>>;
export type PreChatErrors = Partial<Record<PreChatKey, "required" | "invalid">>;

/** The public agent config's form; a malformed value means "no form". */
export const publicPreChatFormSchema = z
  .object({
    fields: z
      .array(z.object({ key: z.enum(PRE_CHAT_KEYS), required: z.boolean() }))
      .min(1),
  })
  .nullable()
  .optional()
  .catch(null);

export const PRE_CHAT_INPUT = {
  name: {
    type: "text",
    inputMode: "text",
    autoComplete: "name",
    maxLength: 120,
  },
  email: {
    type: "email",
    inputMode: "email",
    autoComplete: "email",
    maxLength: 254,
  },
  phone: {
    type: "tel",
    inputMode: "tel",
    autoComplete: "tel",
    maxLength: 40,
  },
} as const;

/** The server's own checks (shared module), so both always agree. */
export function validatePreChat(
  fields: PreChatField[],
  values: PreChatValues,
): PreChatErrors {
  return checkVisitorDetails(fields, values).errors;
}

/** Only the enabled, non-empty fields, trimmed: what is sent to the server. */
export function preChatPayload(
  fields: PreChatField[],
  values: PreChatValues,
): PreChatValues {
  const payload: PreChatValues = {};
  for (const { key } of fields) {
    const value = values[key]?.trim();
    if (value) payload[key] = value;
  }
  return payload;
}

/**
 * The server's pre-chat 422: the owner's current form (shown as is, so a
 * change by the owner is picked up exactly then) and the problem per field.
 */
export function preChatRefusalFromResponse(
  body: unknown,
): { fields: PreChatField[]; errors: PreChatErrors } | null {
  const parsed = z
    .object({
      code: z.literal("widget.prechat_invalid"),
      form: publicPreChatFormSchema,
      errors: z
        .partialRecord(z.enum(PRE_CHAT_KEYS), z.enum(["required", "invalid"]))
        .catch({}),
    })
    .safeParse(body);
  if (!parsed.success || !parsed.data.form) return null;
  return { fields: parsed.data.form.fields, errors: parsed.data.errors };
}

const fieldSettingSchema = z.object({
  enabled: z.boolean(),
  required: z.boolean(),
});

/** The owner's saved setting (agent GET); a malformed value reads as unset. */
export const preChatSettingSchema = z
  .object({
    enabled: z.boolean(),
    fields: z.object({
      name: fieldSettingSchema,
      email: fieldSettingSchema,
      phone: fieldSettingSchema,
    }),
  })
  .nullable()
  .optional()
  .catch(null);

export type PreChatSetting = NonNullable<z.infer<typeof preChatSettingSchema>>;

/** Off, with name and phone suggested once the owner turns it on. */
export const DEFAULT_PRE_CHAT_SETTING: PreChatSetting = {
  enabled: false,
  fields: {
    name: { enabled: true, required: false },
    email: { enabled: false, required: false },
    phone: { enabled: true, required: false },
  },
};

export function hasEnabledField(setting: PreChatSetting): boolean {
  return PRE_CHAT_KEYS.some((key) => setting.fields[key].enabled);
}

/**
 * The visitor's answers for the chat transport's fetch, which runs outside
 * render (so not React state). Sent until the server says they are stored;
 * a new conversation gets them again. In memory only.
 */
export function createPreChatStore() {
  let values: PreChatValues | null = null;
  let stored = false;
  return {
    set: (next: PreChatValues | null) => {
      values = next;
      stored = false;
    },
    toSend: () => (stored ? null : values),
    markStored: () => {
      stored = true;
    },
    resend: () => {
      stored = false;
    },
  };
}
