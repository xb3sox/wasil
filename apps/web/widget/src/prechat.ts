/**
 * Pre-chat form (issue #56). The server (packages/api widget/pre-chat.ts)
 * is the authority; these checks only show an inline error before sending.
 */
import { checkVisitorDetails } from "@workspace/shared/visitor-details";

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

/** The server's own checks (shared module), so both always agree. */
export function checkPre(
  fields: PreField[],
  values: PreValues,
): Partial<Record<PreKey, PreError>> {
  return checkVisitorDetails(fields, values).errors;
}

/**
 * The server's pre-chat 422: the owner's current form and the problem per
 * field. Null for any other answer.
 */
export function preErrorOf(
  body: unknown,
): { fields: PreField[]; errors: Partial<Record<PreKey, PreError>> } | null {
  const b = body as { code?: unknown; form?: unknown; errors?: unknown } | null;
  if (b?.code !== "widget.prechat_invalid") return null;
  const fields = preFieldsOf(b.form);
  const raw = (b.errors ?? {}) as Record<string, unknown>;
  const errors: Partial<Record<PreKey, PreError>> = {};
  for (const { key } of fields) {
    if (raw[key] === "required" || raw[key] === "invalid")
      errors[key] = raw[key];
  }
  return fields.length > 0 ? { fields, errors } : null;
}
