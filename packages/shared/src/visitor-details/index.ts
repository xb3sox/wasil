/**
 * Visitor contact details (pre-chat form), one implementation for the
 * server, the hosted chat page and the embeddable widget, so a value one
 * accepts the others accept too. Pure, no dependencies (the widget bundles
 * it). Order: trim, then normalise (lowercase, ASCII digits), then check.
 */
export type VisitorDetailKey = "name" | "email" | "phone";
export type VisitorDetailError = "required" | "invalid";

export interface VisitorDetailField {
  key: VisitorDetailKey;
  required: boolean;
}

export type VisitorDetails = Partial<Record<VisitorDetailKey, string>>;

const NAME_MAX = 120;

/** Arabic-Indic and Persian digits to ASCII. */
export function toAsciiDigits(value: string): string {
  return value.replace(/[٠-٩۰-۹]/g, (ch) => {
    const code = ch.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

// Local part without separators; dot-separated letter/digit labels (IDN
// letters allowed), a letters-only top-level label.
const EMAIL_RE =
  /^(?=[^@]{1,64}@)[^\s@,;:<>()[\]".\\\p{Cc}]+(?:\.[^\s@,;:<>()[\]".\\\p{Cc}]+)*@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+\p{L}{2,63}$/u;

/** Trimmed, lowercased, then checked (length on the lowercased value). */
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

/** Trimmed, at most 120 characters; null when empty. */
export function normalizeVisitorName(raw: string): string | null {
  const value = raw.trim().slice(0, NAME_MAX);
  return value || null;
}

/**
 * Checks answers for these fields: missing required ones and invalid
 * values are errors; `details` holds the normalised values (only for the
 * given fields, so a field not asked for is never kept).
 */
export function checkVisitorDetails(
  fields: readonly VisitorDetailField[],
  values: VisitorDetails | null | undefined,
): {
  details: VisitorDetails;
  errors: Partial<Record<VisitorDetailKey, VisitorDetailError>>;
} {
  const details: VisitorDetails = {};
  const errors: Partial<Record<VisitorDetailKey, VisitorDetailError>> = {};
  for (const { key, required } of fields) {
    const raw = values?.[key]?.trim() ?? "";
    if (!raw) {
      if (required) errors[key] = "required";
      continue;
    }
    const value =
      key === "email"
        ? normalizeVisitorEmail(raw)
        : key === "phone"
          ? normalizeVisitorPhone(raw)
          : normalizeVisitorName(raw);
    if (value) details[key] = value;
    else errors[key] = "invalid";
  }
  return { details, errors };
}
