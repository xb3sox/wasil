import * as z from "zod";

import { withDeadline } from "../../../../widget/src/deadline";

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

// Local part without separators; dot-separated letter/digit labels (IDN
// letters allowed), a letters-only top-level label.
const EMAIL_RE =
  /^(?=[^@]{1,64}@)[^\s@,;:<>()[\]".\\\p{Cc}]+(?:\.[^\s@,;:<>()[\]".\\\p{Cc}]+)*@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+\p{L}{2,63}$/u;
const ARABIC_DIGITS = /[٠-٩۰-۹]/g;

function toAsciiDigits(value: string): string {
  return value.replace(ARABIC_DIGITS, (ch) => {
    const code = ch.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

/** Same shapes the server accepts: E.164, or a Saudi mobile or landline in local form. */
export function isValidVisitorPhone(raw: string): boolean {
  const compact = toAsciiDigits(raw.trim()).replace(/[\s\-().]/g, "");
  return (
    /^(?:\+?966|00966|0)?5\d{8}$/.test(compact) ||
    /^(?:\+?966|00966|0)1[1-7]\d{7}$/.test(compact) ||
    /^(?:\+|00)[1-9]\d{7,14}$/.test(compact)
  );
}

export function validatePreChat(
  fields: PreChatField[],
  values: PreChatValues,
): PreChatErrors {
  const errors: PreChatErrors = {};
  for (const { key, required } of fields) {
    const value = values[key]?.trim() ?? "";
    if (!value) {
      if (required) errors[key] = "required";
      continue;
    }
    if (key === "email" && !EMAIL_RE.test(value.toLowerCase())) {
      errors[key] = "invalid";
    }
    if (key === "phone" && !isValidVisitorPhone(value)) {
      errors[key] = "invalid";
    }
  }
  return errors;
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

/** `widget.prechat_required` / `_invalid` with the field in `message`. */
export function preChatErrorFromResponse(body: unknown): PreChatErrors | null {
  const parsed = z
    .object({
      code: z.enum(["widget.prechat_required", "widget.prechat_invalid"]),
      message: z.enum(PRE_CHAT_KEYS),
    })
    .safeParse(body);
  if (!parsed.success) return null;
  return {
    [parsed.data.message]:
      parsed.data.code === "widget.prechat_required" ? "required" : "invalid",
  };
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

export interface PreChatAnswers {
  /** The fields the visitor answered. */
  fields: PreChatField[];
  values: PreChatValues;
}

/**
 * The visitor's answers and what goes with the next turn, for the chat
 * transport's fetch, which runs outside render (so not React state). In
 * memory only, never stored.
 */
export function createPreChatStore() {
  let answers: PreChatAnswers | null = null;
  let pending: PreChatValues | null = null;
  return {
    answers: () => answers,
    setAnswers: (next: PreChatAnswers | null) => {
      answers = next;
      pending = null;
    },
    pending: () => pending,
    setPending: (next: PreChatValues | null) => {
      pending = next && Object.keys(next).length > 0 ? next : null;
    },
  };
}

/**
 * Starting a conversation with the owner's current fields (`fresh`, null
 * when unreadable). A form not answered yet, or changed since, sends the
 * visitor to it; otherwise only the answers for those fields are sent.
 * Unreadable config fails closed: nothing is sent.
 */
export function prepareConversationStart(
  answers: PreChatAnswers | null,
  fresh: PreChatField[] | null,
):
  | { kind: "review"; fields: PreChatField[] }
  | { kind: "send"; payload: PreChatValues } {
  if (!fresh) return { kind: "send", payload: {} };
  if (
    fresh.length > 0 &&
    (!answers || JSON.stringify(fresh) !== JSON.stringify(answers.fields))
  ) {
    return { kind: "review", fields: fresh };
  }
  return {
    kind: "send",
    payload: answers ? preChatPayload(fresh, answers.values) : {},
  };
}

/** Fields the server reported that the page does not show yet, added. */
export function mergeErrorFields(
  fields: PreChatField[],
  errors: PreChatErrors,
): PreChatField[] {
  const added = PRE_CHAT_KEYS.filter(
    (key) => errors[key] && !fields.some((f) => f.key === key),
  ).map((key) => ({ key, required: errors[key] === "required" }));
  return added.length > 0 ? [...fields, ...added] : fields;
}

/** The agent's current form fields; null when the config cannot be read. */
export async function fetchPreChatFields(
  agentId: string,
): Promise<PreChatField[] | null> {
  try {
    // A stalled read must not hold the message: 5 s, then fail closed.
    const body = await withDeadline(5000, async (signal) => {
      const res = await fetch(
        `/api/widget/${encodeURIComponent(agentId)}/config`,
        { signal },
      );
      const json: unknown = res.ok ? await res.json() : null;
      return json;
    });
    if (body === null) return null;
    const parsed = z
      .object({ agent: z.object({ preChatForm: publicPreChatFormSchema }) })
      .safeParse(body);
    return parsed.success
      ? (parsed.data.agent.preChatForm?.fields ?? [])
      : null;
  } catch {
    return null;
  }
}

export type PreChatSubmitStep =
  | { kind: "stay"; fields: PreChatField[] }
  | { kind: "errors"; fields: PreChatField[]; errors: PreChatErrors }
  | { kind: "start"; fields: PreChatField[]; payload: PreChatValues };

/**
 * What submitting the form does, given the fields shown and the owner's
 * current ones (`fresh`, null when they could not be read): changed fields
 * are shown to fill again (never sent unseen), a form turned off starts the
 * chat with nothing collected, otherwise the usual validation.
 */
export function resolvePreChatSubmit(
  shown: PreChatField[],
  fresh: PreChatField[] | null,
  values: PreChatValues,
): PreChatSubmitStep {
  const fields = fresh ?? shown;
  if (
    fresh &&
    fresh.length > 0 &&
    JSON.stringify(fresh) !== JSON.stringify(shown)
  ) {
    return { kind: "stay", fields };
  }
  const errors = validatePreChat(fields, values);
  if (Object.keys(errors).length > 0) return { kind: "errors", fields, errors };
  return { kind: "start", fields, payload: preChatPayload(fields, values) };
}
