/**
 * WASIL — security sanitation utilities (isomorphic: safe on client + server)
 *
 * Re-authored from chatcn's security.ts (MIT, © 2025 chatcn contributors —
 * https://github.com/leonickson1/chatcn/blob/main/src/components/ui/chat/security.ts)
 * per the ISSUE-127 C1 adoption ruling. Modifications vs upstream (all from
 * the VE line-level audit):
 *   1. sanitizeUrl strips C0 controls + tab/CR/LF BEFORE the protocol test —
 *      browsers ignore those characters, so "ja\tvascript:" must not survive.
 *   2. validateFile returns error CODES (i18n-safe), not English strings —
 *      call sites map codes to localized copy (server errors use the
 *      handleApiError locale; client surfaces use t()).
 *   3. formatReactionCount guards NaN (Number.isNaN only) — upstream
 *      rendered "NaN"; non-NaN non-finite (Infinity) correctly reads as
 *      "999+", not zero.
 *   4. sanitizeFileName also strips CR/LF (log-injection into downstream
 *      loggers) and controls.
 * Deliberately NOT stripped (audit ruling): U+200E/U+200F (RLM/LRM) and
 * U+061C (ALM) — they cannot invert character ORDER the way the override
 * controls can, and ALM is legitimate Arabic number-adjacency punctuation;
 * stripping it would corrupt real Arabic content. The 9 override/isolation
 * controls below are the Trojan-Source vectors and are always removed.
 */

// ── URL sanitation ──────────────────────────────────────────────────────────

const ALLOWED_URL_PROTOCOL = /^(https?:\/\/|mailto:)/i;

/** Characters some URL parsers ignore — strip before any protocol test. */
const URL_CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;

/** Sanitize a URL — only http, https and mailto survive; everything else
 *  (javascript:, data:, vbscript:, mid-string tab/newline tricks, relative
 *  junk) collapses to "#". Never render an unsanitized model/user URL. */
export function sanitizeUrl(url: string | undefined | null): string {
  if (!url) return "#";
  const cleaned = url.replace(URL_CONTROL_CHARS, "").trim();
  if (!ALLOWED_URL_PROTOCOL.test(cleaned)) return "#";
  return cleaned;
}

/** Extract the hostname for DISPLAY (never show the raw URL — userinfo
 *  deceptions like https://user@evil.com must read as the true host). */
export function displayHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

// ── Text sanitation ─────────────────────────────────────────────────────────

/** The 9 bidi override/isolation controls (LRE RLE PDF LRO RLO LRI RLI FSI
 *  PDI) — the Trojan-Source spoofing vectors. Arabic block (U+0600–06FF)
 *  and ALM (U+061C) are untouched: this only removes ORDER-FLIPPING
 *  controls, never legitimate Arabic content. */
const BIDI_OVERRIDE_CHARS = /[\u202A-\u202E\u2066-\u2069]/g;

/** Strip bidi override characters (RLO-style visual-spoofing attacks). */
export function stripBidiOverrides(text: string): string {
  return text.replace(BIDI_OVERRIDE_CHARS, "");
}

/** Truncate message text to prevent rendering DoS. Note: may split a
 *  surrogate pair at the boundary (acceptable — truncation is a last-resort
 *  cap on ABUSE input, applied on ingest, never on stored rows). */
export function truncateMessage(
  text: string,
  maxLength: number = 10_000,
): { text: string; truncated: boolean } {
  if (text.length <= maxLength) return { text, truncated: false };
  return { text: text.slice(0, maxLength) + "…", truncated: true };
}

/** Sanitize a sender/display name — strip bidi, cap length. */
export function sanitizeSenderName(name: string): string {
  return stripBidiOverrides(name).slice(0, 100);
}

// ── File validation ─────────────────────────────────────────────────────────

const BLOCKED_EXTENSIONS = new Set([
  ".exe", ".bat", ".cmd", ".scr", ".pif", ".com",
  ".js", ".jsx", ".ts", ".tsx", ".mjs",
  ".html", ".htm", ".xhtml",
  ".svg",
  ".xml", ".xsl", ".xslt",
  ".hta", ".vbs", ".vbe", ".wsf", ".wsh",
  ".ps1", ".psm1",
  ".sh", ".bash",
]);

const DEFAULT_MAX_FILE_SIZE = 25 * 1024 * 1024; // 25MB

/** i18n-safe error codes — call sites localize (never ship EN strings). */
export type FileValidationCode = "blockedType" | "tooLarge";

export interface FileValidationResult {
  valid: boolean;
  code?: FileValidationCode;
  /** The offending extension (for interpolation in localized copy). */
  ext?: string;
  /** The limit in MB (for interpolation in localized copy). */
  maxMb?: number;
}

export function validateFile(
  file: { name: string; size: number },
  opts?: { maxSize?: number },
): FileValidationResult {
  const maxSize = opts?.maxSize ?? DEFAULT_MAX_FILE_SIZE;
  const parts = file.name.split(".");
  const ext =
    parts.length > 1 ? "." + parts[parts.length - 1].toLowerCase() : "";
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
}

/** Sanitize a file name for display/storage (no path traversal, null bytes,
 *  bidi, CR/LF, or runaway length). */
export function sanitizeFileName(name: string): string {
  let clean = name.replace(/[/\\]/g, "_"); // path traversal
  clean = clean.replace(/[\u0000-\u001F\u007F]/g, ""); // null + C0 + DEL + CR/LF
  clean = clean.replace(BIDI_OVERRIDE_CHARS, "");
  if (clean.length > 100) clean = clean.slice(0, 97) + "...";
  return clean;
}

// ── Emoji validation ────────────────────────────────────────────────────────

const EMOJI_REGEX =
  /^(?:\p{Regional_Indicator}{2}|(\p{Emoji_Presentation}|\p{Emoji}\uFE0F)[\u{1F3FB}-\u{1F3FF}]?(?:\u200D(\p{Emoji_Presentation}|\p{Emoji}\uFE0F)[\u{1F3FB}-\u{1F3FF}]?)*)$/u;

/** Validate that a string is a real emoji (not arbitrary text in a
 *  reaction slot) — skin-tone modifiers (👍🏽) and flag pairs (🇸🇦) included. */
export function isValidEmoji(str: string): boolean {
  return EMOJI_REGEX.test(str) && str.length <= 20;
}

// ── Reaction count safety ───────────────────────────────────────────────────

/** Format a reaction count for display — NaN-safe, capped, floored. */
export function formatReactionCount(count: number): string {
  if (Number.isNaN(count) || count <= 0) return "0";
  if (count > 999) return "999+";
  return String(count);
}
