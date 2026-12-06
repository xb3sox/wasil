/**
 * Isomorphic text, URL and file-name sanitation (safe on client and server).
 * Ported from the legacy app (`src/lib/sanitize.ts`, issue #78), itself
 * re-authored from chatcn's security.ts (MIT, (c) 2025 chatcn contributors,
 * https://github.com/leonickson1/chatcn/blob/main/src/components/ui/chat/security.ts).
 *
 * Deliberately NOT stripped: U+200E/U+200F (LRM/RLM) and U+061C (ALM). They
 * cannot invert character order the way the override controls can, and ALM is
 * legitimate Arabic punctuation. The 9 override/isolation controls are the
 * Trojan-Source vectors and are always removed.
 */

const ALLOWED_URL_PROTOCOL = /^(https?:\/\/|mailto:)/i;

/** C0 controls and DEL: some URL parsers ignore them, so strip before testing. */
// oxlint-disable-next-line no-control-regex -- matching control chars is the point
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;

/** LRE RLE PDF LRO RLO LRI RLI FSI PDI: the Trojan-Source spoofing vectors. */
const BIDI_OVERRIDE_CHARS = /[\u202A-\u202E\u2066-\u2069]/g;

/**
 * Only http, https and mailto survive; anything else (javascript:, data:,
 * control-char scheme tricks, relative paths) collapses to "#".
 */
export const sanitizeUrl = (url: string | undefined | null): string => {
  if (!url) return "#";
  const cleaned = url.replace(CONTROL_CHARS, "").trim();
  return ALLOWED_URL_PROTOCOL.test(cleaned) ? cleaned : "#";
};

/** Hostname for display, so `https://user@evil.com` reads as the true host. */
export const displayHostname = (url: string): string => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
};

/** Strip bidi override characters (RLO-style visual spoofing). */
export const stripBidiOverrides = (text: string): string =>
  text.replace(BIDI_OVERRIDE_CHARS, "");

/** Cap message text to prevent rendering DoS; applied on ingest. */
export const truncateMessage = (
  text: string,
  maxLength = 10_000,
): { text: string; truncated: boolean } =>
  text.length <= maxLength
    ? { text, truncated: false }
    : { text: `${text.slice(0, maxLength)}…`, truncated: true };

/** Sender/display name: no bidi overrides, at most 100 chars. */
export const sanitizeSenderName = (name: string): string =>
  stripBidiOverrides(name).slice(0, 100);

const BLOCKED_EXTENSIONS = new Set([
  ".exe",
  ".bat",
  ".cmd",
  ".scr",
  ".pif",
  ".com",
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".html",
  ".htm",
  ".xhtml",
  ".svg",
  ".xml",
  ".xsl",
  ".xslt",
  ".hta",
  ".vbs",
  ".vbe",
  ".wsf",
  ".wsh",
  ".ps1",
  ".psm1",
  ".sh",
  ".bash",
]);

const DEFAULT_MAX_FILE_SIZE = 25 * 1024 * 1024;

/** i18n-safe codes; call sites map them to localized copy. */
export type FileValidationCode = "blockedType" | "tooLarge";

export interface FileValidationResult {
  valid: boolean;
  code?: FileValidationCode;
  /** The offending extension, for interpolation. */
  ext?: string;
  /** The limit in MB, for interpolation. */
  maxMb?: number;
}

export const validateFile = (
  file: { name: string; size: number },
  opts?: { maxSize?: number },
): FileValidationResult => {
  const maxSize = opts?.maxSize ?? DEFAULT_MAX_FILE_SIZE;
  const dot = file.name.lastIndexOf(".");
  const ext = dot === -1 ? "" : file.name.slice(dot).toLowerCase();
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return { valid: false, code: "blockedType", ext };
  }
  if (file.size > maxSize) {
    return {
      valid: false,
      code: "tooLarge",
      maxMb: Math.round(maxSize / (1024 * 1024)),
    };
  }
  return { valid: true };
};

/** File name for display/storage: no path separators, controls, bidi or runaway length. */
export const sanitizeFileName = (name: string): string => {
  const clean = name
    .replace(/[/\\]/g, "_")
    .replace(CONTROL_CHARS, "")
    .replace(BIDI_OVERRIDE_CHARS, "");
  return clean.length > 100 ? `${clean.slice(0, 97)}...` : clean;
};

const EMOJI_REGEX =
  /^(?:\p{Regional_Indicator}{2}|(\p{Emoji_Presentation}|\p{Emoji}\uFE0F)[\u{1F3FB}-\u{1F3FF}]?(?:\u200D(\p{Emoji_Presentation}|\p{Emoji}\uFE0F)[\u{1F3FB}-\u{1F3FF}]?)*)$/u;

/** A real emoji (skin tones and flag pairs included), not arbitrary text. */
export const isValidEmoji = (str: string): boolean =>
  str.length <= 20 && EMOJI_REGEX.test(str);

/** Reaction count for display: NaN-safe, floored at 0, capped at "999+". */
export const formatReactionCount = (count: number): string => {
  if (Number.isNaN(count) || count <= 0) return "0";
  if (count > 999) return "999+";
  return String(count);
};
