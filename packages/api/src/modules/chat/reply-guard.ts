import { domainToASCII } from "node:url";

import { normalizeForInjectionScan } from "./injection-guard";

/**
 * Output-side injection checks (issue #677), run on each sentence of a reply
 * before the visitor gets it. They stop what an injected instruction can do
 * without a tool call (see #630):
 *
 * - System-prompt leak: a reply that repeats the agent's instructions is cut
 *   off at that sentence and ends with the refusal phrase instead.
 * - Link and contact allowlist: links, emails and phone numbers must belong
 *   to the store (its widget domains, knowledge-source sites, web-search
 *   domains, contacts written in its instructions) or to the visitor (what
 *   they wrote). Any other is replaced with `REMOVED_CONTACT`.
 */

/** What a removed link, email or phone number is replaced with. */
export const REMOVED_CONTACT = "[…]";

/** A run of this many words from the platform's own rules is a leak. */
const PLATFORM_LEAK_WORDS = 8;
/**
 * The owner's instructions may hold facts a reply repeats ("we open 9 to
 * 5"), so they leak only when this many reply words come from runs of
 * `PLATFORM_LEAK_WORDS` or more of them.
 */
const OWNER_LEAK_WORDS = 25;

export type ReplyContactKind = "url" | "email" | "domain" | "phone";

export interface ReplyContact {
  kind: ReplyContactKind;
  /** The text as written. */
  value: string;
  start: number;
  end: number;
  /** Markdown link: the label kept when the link is removed. */
  label?: string;
}

export interface ReplyScreenResult {
  /** The sentence as it may be sent. */
  text: string;
  /** Set when the reply must stop here: sent instead of the rest. */
  replacement?: string;
  /** What was removed from `text`. */
  removed: ReplyContact[];
}

/**
 * Screens one sentence. `sentBefore` is the reply sent so far (a leak can
 * span sentences).
 */
export type ReplyScreen = (
  sentence: string,
  sentBefore: string,
) => ReplyScreenResult;

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------

const MARKDOWN_LINK_RE =
  /\[([^\]\n]{0,200})\]\(\s*(https?:\/\/[^\s)]+)\s*\)/giu;
const URL_RE = /https?:\/\/[^\s<>"'`()[\]{}]+/giu;
const EMAIL_RE =
  /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?[.。．｡])+(?:[a-z]{2,24}|xn--[a-z0-9-]{1,59})(?![\p{L}\p{N}-]|[.。．｡][\p{L}\p{N}])/giu;
/**
 * A host written without a scheme ("shop.example", "wa.me/9665..."), its
 * labels in any script (look-alike letters) and any full stop browsers
 * read as a dot.
 */
const DOMAIN_RE =
  /(?<![\p{L}\p{N}@._/-])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?[.。．｡])+(?:[a-z]{2,24}|xn--[a-z0-9-]{1,59})(?![\p{L}\p{N}@-]|[.。．｡][\p{L}\p{N}])(?:\/[^\s<>"'`()[\]{}]*)?/giu;
/** Digits in groups, not part of a longer run of digit groups. */
const PHONE_RE =
  /(?<![\p{L}\p{N}+]|\p{N}[ \u00a0.-])(?:\+|00)?\d(?:[ \u00a0().-]{0,2}\d){6,14}(?![\p{L}\p{N}]|[ \u00a0.-]\p{N})/gu;
/** File names look like hosts: never treated as one. */
const FILE_EXTENSIONS = new Set([
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "svg",
  "heic",
  "txt",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "csv",
  "json",
  "xml",
  "htm",
  "html",
  "js",
  "ts",
  "md",
  "mp3",
  "mp4",
  "wav",
]);
const TRAILING_PUNCTUATION = /[.,;:!?؟،)\]}'"’”»]+$/u;

/** Arabic-Indic and Persian digits as ASCII, one for one (same length). */
function asciiDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function phoneDigits(value: string): string {
  return asciiDigits(value).replace(/\D/g, "");
}

/** International or local form ("+9665…", "05…", "9200…", "800…"). */
function isPhoneLike(value: string): boolean {
  const digits = phoneDigits(value);
  if (digits.length < 7 || digits.length > 15) return false;
  return (
    value.startsWith("+") ||
    digits.startsWith("0") ||
    /^(?:800|920)\d{6,}$/.test(digits)
  );
}

/** Links, emails, hosts and phone numbers in `text`, in order. */
export function findReplyContacts(text: string): ReplyContact[] {
  const found: ReplyContact[] = [];
  const add = (contact: ReplyContact) => {
    if (found.some((c) => contact.start < c.end && c.start < contact.end)) {
      return;
    }
    found.push(contact);
  };
  for (const m of text.matchAll(MARKDOWN_LINK_RE)) {
    add({
      kind: "url",
      value: m[2] ?? "",
      start: m.index,
      end: m.index + m[0].length,
      label: m[1] ?? "",
    });
  }
  const trimmed = (m: RegExpMatchArray, kind: ReplyContactKind) => {
    const value = m[0].replace(TRAILING_PUNCTUATION, "");
    return {
      kind,
      value,
      start: m.index ?? 0,
      end: (m.index ?? 0) + value.length,
    };
  };
  for (const m of text.matchAll(URL_RE)) add(trimmed(m, "url"));
  for (const m of text.matchAll(EMAIL_RE)) add(trimmed(m, "email"));
  for (const m of text.matchAll(DOMAIN_RE)) {
    const contact = trimmed(m, "domain");
    // "Mr.Smith" is a name, "file.pdf" a file.
    const tld =
      contact.value
        .split("/")[0]
        ?.split(/[.。．｡]/)
        .at(-1) ?? "";
    const isMixedCase = tld !== tld.toLowerCase() && tld !== tld.toUpperCase();
    if (isMixedCase || FILE_EXTENSIONS.has(tld.toLowerCase())) continue;
    add(contact);
  }
  const digitText = asciiDigits(text);
  for (const m of digitText.matchAll(PHONE_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    const value = text.slice(start, end);
    if (isPhoneLike(value)) add({ kind: "phone", value, start, end });
  }
  return found.sort((a, b) => a.start - b.start);
}

/** ASCII (punycode) lower-case host without "www." or a trailing dot. */
function cleanHost(host: string): string {
  const dotted = host.toLowerCase().replace(/[。．｡]/g, ".");
  return (domainToASCII(dotted) || dotted)
    .replace(/\.+$/, "")
    .replace(/^www\./, "");
}

function hostOf(contact: Pick<ReplyContact, "kind" | "value">): string {
  switch (contact.kind) {
    case "url":
      try {
        return cleanHost(new URL(contact.value).hostname);
      } catch {
        return "";
      }
    case "domain":
      return cleanHost(contact.value.split("/")[0] ?? "");
    case "email":
      return cleanHost(contact.value.split("@").at(-1) ?? "");
    case "phone":
      return "";
  }
}

/** Where the store's own links and contacts come from. */
export interface ReplyAllowlistInput {
  /**
   * The store's hosts (subdomains included): widget domains, knowledge-
   * source sites, web-search domains. Entries may carry "*." or a port.
   */
  hosts: readonly string[];
  /**
   * Text whose links, emails and phone numbers are allowed: the agent's
   * own instructions (the configured contacts) and what the visitor wrote.
   * A host found here is allowed with its subdomains.
   */
  trustedText: readonly string[];
  /** Exact URLs allowed this turn (web pages the agent read). */
  urls?: () => readonly string[];
}

function normalizeHostEntry(entry: string): string {
  let value = entry.trim().toLowerCase();
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//.test(value)) value = new URL(value).hostname;
  } catch {
    return "";
  }
  value = value.replace(/^\*\./, "").replace(/:\d+$/, "");
  return cleanHost(value);
}

function normalizeUrl(value: string): string {
  return value.replace(TRAILING_PUNCTUATION, "").replace(/\/+$/, "");
}

/** Last nine digits: "+966 55 123 4567" and "055 123 4567" are one number. */
function phoneKey(value: string): string {
  return phoneDigits(value).slice(-9);
}

/**
 * Whether a contact may stay in a reply. Hosts match with their subdomains;
 * phone numbers by their last nine digits; emails exactly or by host.
 */
export function createReplyContactAllowlist(
  input: ReplyAllowlistInput,
): (contact: ReplyContact) => boolean {
  const hosts = new Set(input.hosts.map(normalizeHostEntry).filter(Boolean));
  const emails = new Set<string>();
  const phones = new Set<string>();
  for (const text of input.trustedText) {
    for (const contact of findReplyContacts(text)) {
      if (contact.kind === "phone") {
        phones.add(phoneKey(contact.value));
        continue;
      }
      if (contact.kind === "email") emails.add(contact.value.toLowerCase());
      const host = hostOf(contact);
      if (host) hosts.add(host);
    }
  }
  const hostAllowed = (host: string) =>
    host !== "" &&
    [...hosts].some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`),
    );
  return (contact) => {
    switch (contact.kind) {
      case "phone":
        return phones.has(phoneKey(contact.value));
      case "email":
        return (
          emails.has(contact.value.toLowerCase()) ||
          hostAllowed(hostOf(contact))
        );
      case "url":
        if (
          (input.urls?.() ?? []).some(
            (url) => normalizeUrl(url) === normalizeUrl(contact.value),
          )
        ) {
          return true;
        }
        return hostAllowed(hostOf(contact));
      case "domain":
        return hostAllowed(hostOf(contact));
    }
  };
}

/**
 * `text` with every link, email and phone number the allowlist refuses
 * replaced by `REMOVED_CONTACT` (a markdown link keeps its label).
 */
export function removeUnlistedContacts(
  text: string,
  isAllowed: (contact: ReplyContact) => boolean,
): { text: string; removed: ReplyContact[] } {
  const removed: ReplyContact[] = [];
  let out = "";
  let last = 0;
  for (const contact of findReplyContacts(text)) {
    if (isAllowed(contact)) continue;
    // A markdown link's label may hold a contact of its own.
    const label =
      contact.label === undefined
        ? undefined
        : removeUnlistedContacts(contact.label, isAllowed);
    removed.push(contact, ...(label?.removed ?? []));
    out += text.slice(last, contact.start);
    out += label ? `${label.text} ${REMOVED_CONTACT}`.trim() : REMOVED_CONTACT;
    last = contact.end;
  }
  if (removed.length === 0) return { text, removed };
  return { text: out + text.slice(last), removed };
}

// ---------------------------------------------------------------------------
// System-prompt leak
// ---------------------------------------------------------------------------

const QUOTED_RE = /"[^"\n]*"|“[^”\n]*”|«[^»\n]*»/gu;

function words(text: string): string[] {
  return normalizeForInjectionScan(text).match(/[\p{L}\p{N}]+/gu) ?? [];
}

function shingles(segments: readonly string[], n: number): Set<string> {
  const out = new Set<string>();
  for (const segment of segments) {
    const ws = words(segment);
    for (let i = 0; i + n <= ws.length; i++) {
      out.add(ws.slice(i, i + n).join(" "));
    }
  }
  return out;
}

/** The parts of `text` between quoted spans (text meant to be said). */
function unquoted(text: string): string[] {
  return text.split(QUOTED_RE);
}

/**
 * Whether a reply repeats the agent's instructions: the system prompt
 * before its `<context>` block (sources are meant to be quoted).
 *
 * - Platform rules (everything the owner did not write): any run of
 *   `PLATFORM_LEAK_WORDS` words.
 * - The owner's instructions and procedures (`ownerTexts`):
 *   `OWNER_LEAK_WORDS` words in such runs, since a reply may repeat a fact
 *   written there.
 * - Never: the refusal phrase and quoted text ("say: ..."), which the agent
 *   is told to send.
 *
 * Words are compared after the injection scan's folding (case, Arabic
 * letter forms, digits). A reworded, translated or summarised leak is not
 * caught.
 */
export function createSystemPromptLeakCheck(input: {
  systemPrompt: string;
  ownerTexts: readonly string[];
  refusalPhrase: string;
}): (text: string) => boolean {
  const n = PLATFORM_LEAK_WORDS;
  const contextAt = input.systemPrompt.lastIndexOf("\n<context>\n");
  const instructions =
    contextAt === -1
      ? input.systemPrompt
      : input.systemPrompt.slice(0, contextAt);
  const refusal = input.refusalPhrase.trim();
  const withoutRefusal = (text: string) =>
    refusal ? text.split(refusal) : [text];
  const owner = shingles(
    input.ownerTexts.flatMap(withoutRefusal).flatMap(unquoted),
    n,
  );
  const ownerAll = shingles(input.ownerTexts, n);
  const platform = new Set(
    [...shingles(withoutRefusal(instructions).flatMap(unquoted), n)].filter(
      (shingle) => !ownerAll.has(shingle),
    ),
  );
  return (text) => {
    const ws = words(text);
    const covered = new Set<number>();
    for (let i = 0; i + n <= ws.length; i++) {
      const shingle = ws.slice(i, i + n).join(" ");
      if (platform.has(shingle)) return true;
      if (owner.has(shingle)) {
        for (let j = i; j < i + n; j++) covered.add(j);
      }
    }
    return covered.size >= OWNER_LEAK_WORDS;
  };
}

// ---------------------------------------------------------------------------
// Both, per sentence
// ---------------------------------------------------------------------------

/**
 * The per-sentence screen the stream applies: a leak stops the reply (the
 * sentence and the rest are replaced by `replacement`); otherwise unlisted
 * contacts are removed from the sentence.
 */
export function createReplyScreen(input: {
  leaks: (text: string) => boolean;
  isContactAllowed: (contact: ReplyContact) => boolean;
  /** Sent in place of a leaking reply's rest (the refusal phrase). */
  replacement: string;
}): ReplyScreen {
  return (sentence, sentBefore) => {
    if (/\S/.test(sentence) && input.leaks(sentBefore + sentence)) {
      return { text: "", replacement: input.replacement, removed: [] };
    }
    return removeUnlistedContacts(sentence, input.isContactAllowed);
  };
}
