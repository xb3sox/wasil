/**
 * Pre-chat form (issue #56). The server (packages/api widget/pre-chat.ts)
 * is the authority; these checks only show an inline error before sending.
 */
export type PreKey = "name" | "email" | "phone";
export type PreError = "required" | "invalid";

export interface PreField {
  key: PreKey;
  required: boolean;
}

export type PreValues = Partial<Record<PreKey, string>>;

const KEYS: ReadonlySet<unknown> = new Set(["name", "email", "phone"]);

/** The agent config's enabled fields; anything malformed means no form. */
export function preFieldsOf(value: unknown): PreField[] {
  const fields = (value as { fields?: unknown } | null | undefined)?.fields;
  if (!Array.isArray(fields)) return [];
  return (fields as { key?: unknown; required?: unknown }[]).flatMap((f) =>
    KEYS.has(f?.key as PreKey)
      ? [{ key: f.key as PreKey, required: f.required === true }]
      : [],
  );
}

const ascii = (value: string) =>
  value.replace(/[٠-٩۰-۹]/g, (ch) => {
    const code = ch.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });

/** E.164, or a Saudi number in local form (05…, 5…, 9665…, 011…). */
export function isPhone(raw: string): boolean {
  const c = ascii(raw.trim()).replace(/[\s\-().]/g, "");
  return (
    /^(?:\+?966|00966|0)?5\d{8}$/.test(c) ||
    /^(?:\+?966|00966|0)1[1-7]\d{7}$/.test(c) ||
    /^(?:\+|00)[1-9]\d{7,14}$/.test(c)
  );
}

const isEmail = (raw: string) =>
  /^(?=[^@]{1,64}@)[^\s@,;:<>()[\]".\\\p{Cc}]+(?:\.[^\s@,;:<>()[\]".\\\p{Cc}]+)*@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+\p{L}{2,63}$/u.test(
    raw.trim(),
  );

/** The first problem per field, in field order. */
export function checkPre(
  fields: PreField[],
  values: PreValues,
): Partial<Record<PreKey, PreError>> {
  const errors: Partial<Record<PreKey, PreError>> = {};
  for (const { key, required } of fields) {
    const v = values[key]?.trim() ?? "";
    if (!v) {
      if (required) errors[key] = "required";
    } else if (
      (key === "email" && !isEmail(v)) ||
      (key === "phone" && !isPhone(v))
    ) {
      errors[key] = "invalid";
    }
  }
  return errors;
}

/** The server's 422 for a field, or null for any other answer. */
export function preErrorOf(
  body: unknown,
): { key: PreKey; error: PreError } | null {
  const b = body as { code?: unknown; message?: unknown } | null;
  const key = b?.message as PreKey;
  if (!KEYS.has(key)) return null;
  if (b?.code === "widget.prechat_required") return { key, error: "required" };
  if (b?.code === "widget.prechat_invalid") return { key, error: "invalid" };
  return null;
}

/** The owner's current fields differ from the shown ones: show them first. */
export const mustReview = (shown: PreField[], fresh: PreField[] | null) =>
  !!fresh &&
  fresh.length > 0 &&
  JSON.stringify(fresh) !== JSON.stringify(shown);

/** Only the answers for these fields; null when none is left. */
export function pickPre(
  values: PreValues,
  fields: PreField[],
): PreValues | null {
  const out: PreValues = {};
  for (const { key } of fields) if (values[key]) out[key] = values[key];
  return Object.keys(out).length > 0 ? out : null;
}
