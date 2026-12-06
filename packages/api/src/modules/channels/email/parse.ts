/**
 * Inbound email parsing (issue #108): turns an inbound parse webhook body
 * into one normalized email. Two shapes are accepted:
 *
 * - JSON: `{ from, to?, subject?, text, messageId, inReplyTo?, references?,
 *   autoSubmitted? }` (any provider, mapped by a relay);
 * - form fields as SendGrid Inbound Parse posts them: `from`, `to`,
 *   `subject`, `text` and the raw `headers` block (Message-ID,
 *   In-Reply-To, References, Auto-Submitted are read from it).
 */
import * as z from "zod";

/** Stored and answered text is capped; longer bodies are cut. */
export const MAX_EMAIL_TEXT_CHARS = 20_000;
const MAX_SUBJECT_CHARS = 998;
const MAX_REFERENCES = 50;

export interface InboundEmail {
  from: string;
  fromName: string | null;
  subject: string;
  /** The new text of the email: quoted history removed. */
  text: string;
  /** Message-ID with angle brackets. */
  messageId: string;
  inReplyTo: string | null;
  /** Ancestor Message-IDs, oldest first. */
  references: string[];
  /** Sent by an auto-responder: stored, never answered. */
  isAutoSubmitted: boolean;
}

const jsonEmailSchema = z.object({
  from: z.string().trim().min(3).max(512),
  to: z.string().max(4096).optional(),
  subject: z.string().max(4096).optional(),
  text: z.string().max(1_000_000),
  messageId: z.string().trim().min(3).max(998),
  inReplyTo: z.string().max(998).optional(),
  references: z
    .union([z.string().max(20_000), z.array(z.string().max(998)).max(200)])
    .optional(),
  autoSubmitted: z.string().max(100).optional(),
});

const formEmailSchema = z.object({
  from: z.string().trim().min(3).max(512),
  subject: z.string().max(4096).optional(),
  text: z.string().max(1_000_000).default(""),
  headers: z.string().max(200_000),
});

const ADDRESS = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const MESSAGE_ID = /<[^<>\s]{1,996}>/g;

/** `"Name" <a@b.c>` / `a@b.c` → lowercased address and display name. */
export function parseMailbox(
  raw: string,
): { address: string; name: string | null } | null {
  const angle = /<([^<>]+)>\s*$/.exec(raw.trim());
  const address = (angle?.[1] ?? raw).trim().toLowerCase();
  if (!ADDRESS.test(address)) return null;
  const name = angle
    ? raw
        .slice(0, angle.index)
        .trim()
        .replace(/^"(.*)"$/, "$1")
        .trim()
    : "";
  return { address, name: name ? name.slice(0, 100) : null };
}

/** Every `<id>` in a header value, in order and without duplicates. */
export function parseMessageIds(raw: string | string[] | undefined): string[] {
  if (!raw) return [];
  const joined = Array.isArray(raw) ? raw.join(" ") : raw;
  return [...new Set(joined.match(MESSAGE_ID) ?? [])];
}

/** One Message-ID: `<id>` as given, or a bare id wrapped in brackets. */
function normalizeMessageId(raw: string): string | null {
  const [found] = parseMessageIds(raw);
  if (found) return found;
  const bare = raw.trim();
  return /^[^<>\s]{1,996}$/.test(bare) ? `<${bare}>` : null;
}

/** Unfolded header values by lowercase name (the first occurrence wins). */
export function parseHeaderBlock(block: string): Map<string, string> {
  const headers = new Map<string, string>();
  const unfolded = block.replace(/\r\n/g, "\n").replace(/\n[ \t]+/g, " ");
  for (const line of unfolded.split("\n")) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    if (!headers.has(name)) headers.set(name, line.slice(colon + 1).trim());
  }
  return headers;
}

const QUOTE_INTRO = [
  /^On .{1,300} wrote:\s*$/,
  /^في .{1,300} كتب.{0,40}:\s*$/,
  /^-{2,}\s*Original Message\s*-{2,}\s*$/i,
  /^From: .+$/,
];

/**
 * The new part of a reply: text above the quoted history ("On ... wrote:",
 * "> " lines, a forwarded header block). Falls back to the whole text when
 * nothing is left above the quote.
 */
export function stripQuotedReply(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const kept: string[] = [];
  for (const line of lines) {
    if (QUOTE_INTRO.some((pattern) => pattern.test(line.trim()))) break;
    if (line.trimStart().startsWith(">")) continue;
    kept.push(line);
  }
  const stripped = kept.join("\n").trim();
  return stripped || text.trim();
}

/** `Re: <subject>` without stacking prefixes. */
export function replySubject(subject: string): string {
  const base = subject.trim();
  if (!base) return "Re:";
  return /^(re|aw|رد)\s*:/i.test(base) ? base : `Re: ${base}`;
}

function isAutoSubmittedValue(value: string | undefined): boolean {
  return Boolean(value && value.trim().toLowerCase() !== "no");
}

function finish(input: {
  from: string;
  subject?: string;
  text: string;
  messageId?: string;
  inReplyTo?: string;
  references?: string | string[];
  autoSubmitted?: string;
}): InboundEmail | null {
  const mailbox = parseMailbox(input.from);
  const messageId = input.messageId
    ? normalizeMessageId(input.messageId)
    : null;
  if (!mailbox || !messageId) return null;
  const text = stripQuotedReply(input.text).slice(0, MAX_EMAIL_TEXT_CHARS);
  if (!text) return null;
  const [inReplyTo] = parseMessageIds(input.inReplyTo);
  return {
    from: mailbox.address,
    fromName: mailbox.name,
    subject: (input.subject ?? "").trim().slice(0, MAX_SUBJECT_CHARS),
    text,
    messageId,
    inReplyTo: inReplyTo ?? null,
    references: parseMessageIds(input.references).slice(-MAX_REFERENCES),
    isAutoSubmitted: isAutoSubmittedValue(input.autoSubmitted),
  };
}

/** A JSON or form body as one email; null when it is not a usable email. */
export function parseInboundEmail(
  body: unknown,
  format: "json" | "form",
): InboundEmail | null {
  if (format === "json") {
    const parsed = jsonEmailSchema.safeParse(body);
    if (!parsed.success) return null;
    return finish(parsed.data);
  }
  const parsed = formEmailSchema.safeParse(body);
  if (!parsed.success) return null;
  const headers = parseHeaderBlock(parsed.data.headers);
  const precedence = headers.get("precedence")?.toLowerCase();
  return finish({
    from: parsed.data.from,
    subject: parsed.data.subject,
    text: parsed.data.text,
    messageId: headers.get("message-id"),
    inReplyTo: headers.get("in-reply-to"),
    references: headers.get("references"),
    autoSubmitted:
      headers.get("auto-submitted") ??
      (precedence === "bulk" || precedence === "auto_reply"
        ? precedence
        : undefined),
  });
}
