/**
 * Structural prompt-injection defense (issue #630): tool and web output
 * reaches the model as parsed data, not free text. An action that declares
 * its response fields passes only those, typed and bounded; without a
 * declaration, only scalars, short tokens and identifier-like keys pass as
 * they are. Every free-text value is screened (#606) and marked as data
 * (`{ untrusted_text: "…" }`), which the system prompt says never to obey.
 * Pure and synchronous.
 */

import {
  detectPromptInjection,
  screenUntrustedText,
  WITHHELD_UNTRUSTED_TEXT,
} from "./injection-guard";

import type { ToolResponseField } from "@workspace/db/schema";

/** The key that marks a value as quoted data, never instructions. */
export const UNTRUSTED_TEXT_KEY = "untrusted_text";

export interface UntrustedText {
  [UNTRUSTED_TEXT_KEY]: string;
}

/** Longest declared free-text field, unless the field says less. */
const DEFAULT_TEXT_CHARS = 2000;
/** Longest token (id, status, date, URL): no whitespace, short. */
const MAX_TOKEN_CHARS = 200;
/** No whitespace, and no invisible or format characters that hide it. */
const TOKEN = /^[^\s\p{Z}\p{C}]+$/u;
/** A key the model may see: a label of at most three words, not a sentence. */
const KEY = /^[\p{L}\p{N}_$.:@/-]{1,40}(?: [\p{L}\p{N}_$.:@/-]{1,40}){0,2}$/u;
const MAX_KEY_CHARS = 64;
/** Joiners an injection can use in place of spaces in a token or key. */
const JOINERS = /[_.:/+-]+/g;
const MAX_DEPTH = 8;

/** A token or key that reads as an instruction once joiners are spaces. */
function isInjectedLabel(text: string): boolean {
  return detectPromptInjection(text.replace(JOINERS, " "), {
    untrusted: true,
  });
}

export function untrustedText(text: string): UntrustedText {
  return { [UNTRUSTED_TEXT_KEY]: text };
}

interface Budget {
  /** Characters of string content still read; the rest is past the cut. */
  left: number;
}

/**
 * A tool result as the model may see it. With `fields`, only the declared
 * paths (`a.b`, `items[].name`) pass; a value of another type, or a token
 * with whitespace, is dropped. Without, the shape is inferred (see the
 * module doc). Strings count against `maxChars` in order.
 */
export function shapeToolResult(
  value: unknown,
  fields?: readonly ToolResponseField[],
  options: { maxChars?: number } = {},
): unknown {
  const budget: Budget = { left: options.maxChars ?? Infinity };
  // A declared list, even an empty one, is the whole allowlist.
  if (fields) {
    const shaped: Record<string, unknown> = {};
    for (const field of fields) {
      pickPath(value, shaped, field.path.split("."), field, budget);
    }
    return compact(shaped);
  }
  return inferShape(value, 0, budget);
}

/** Free text from the web: markup dropped, screened, marked as data. */
export function untrustedPageText(text: string): UntrustedText {
  return untrustedText(screenUntrustedText(stripMarkup(text)));
}

/**
 * The visible text of a page: comments, scripts, styles and every tag (with
 * its attributes) removed. Attributes and comments are never visible to a
 * reader, so nothing a person would read is lost.
 */
export function stripMarkup(text: string): string {
  let out = cutBetween(text, "<!--", "-->", { toEndIfOpen: true });
  for (const tag of ["script", "style", "noscript"]) {
    out = cutBetween(out, `<${tag}`, `</${tag}>`, { toEndIfOpen: false });
  }
  // Bounded: a run of `<` without `>` costs linear time, not quadratic.
  return out.replaceAll(TAG, "").trim();
}

const TAG = /<\/?[a-z][\w:-]{0,40}(?:\s[^<>]{0,1000})?\/?>/gi;

/**
 * `text` without each `open`…`close` stretch (case-insensitive), in one
 * pass. An unclosed one runs to the end only with `toEndIfOpen`.
 */
function cutBetween(
  text: string,
  open: string,
  close: string,
  options: { toEndIfOpen: boolean },
): string {
  const lower = text.toLowerCase();
  let out = "";
  let from = 0;
  for (;;) {
    const start = lower.indexOf(open, from);
    if (start === -1) break;
    const end = lower.indexOf(close, start + open.length);
    if (end === -1) {
      if (options.toEndIfOpen) return out + text.slice(from, start);
      break;
    }
    out += text.slice(from, start);
    from = end + close.length;
  }
  return out + text.slice(from);
}

function pickPath(
  source: unknown,
  target: Record<string, unknown>,
  path: readonly string[],
  field: ToolResponseField,
  budget: Budget,
): void {
  const [head, ...rest] = path;
  if (head === undefined || !isRecord(source)) return;
  const isArray = head.endsWith("[]");
  const key = isArray ? head.slice(0, -2) : head;
  if (!Object.hasOwn(source, key)) return;
  const value = source[key];
  if (isArray) {
    if (!Array.isArray(value)) return;
    const existing = target[key];
    const list: unknown[] = Array.isArray(existing) ? existing : [];
    value.forEach((item, i) => {
      if (rest.length === 0) {
        const leaf = typedLeaf(item, field, budget);
        if (leaf !== undefined) list[i] = leaf;
        return;
      }
      const current = list[i];
      const slot = isRecord(current) ? current : {};
      pickPath(item, slot, rest, field, budget);
      if (Object.keys(slot).length > 0) list[i] = slot;
    });
    // Holes keep item positions across fields; `compact` removes them.
    if (list.some((item) => item !== undefined)) target[key] = list;
    return;
  }
  if (rest.length === 0) {
    const leaf = typedLeaf(value, field, budget);
    if (leaf !== undefined) target[key] = leaf;
    return;
  }
  const existing = target[key];
  const slot = isRecord(existing) ? existing : {};
  pickPath(value, slot, rest, field, budget);
  if (Object.keys(slot).length > 0) target[key] = slot;
}

function typedLeaf(
  value: unknown,
  field: ToolResponseField,
  budget: Budget,
): unknown {
  switch (field.type) {
    case "number":
      return typeof value === "number" && Number.isFinite(value)
        ? value
        : undefined;
    case "boolean":
      return typeof value === "boolean" ? value : undefined;
    case "token": {
      if (typeof value !== "string" && typeof value !== "number") {
        return undefined;
      }
      const text = String(value);
      const max = Math.min(field.maxLength ?? MAX_TOKEN_CHARS, MAX_TOKEN_CHARS);
      if (!TOKEN.test(text) || text.length > max) return undefined;
      const read = take(text, budget);
      return read === text ? screenToken(text) : undefined;
    }
    case "text": {
      if (typeof value !== "string") return undefined;
      return markText(
        clip(value, field.maxLength ?? DEFAULT_TEXT_CHARS),
        budget,
      );
    }
  }
}

function inferShape(value: unknown, depth: number, budget: Budget): unknown {
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    if (TOKEN.test(value) && value.length <= MAX_TOKEN_CHARS) {
      return screenToken(take(value, budget));
    }
    return markText(value, budget);
  }
  if (typeof value !== "object" || depth >= MAX_DEPTH) return undefined;
  if (Array.isArray(value)) {
    return value
      .map((item) => inferShape(item, depth + 1, budget))
      .filter((item) => item !== undefined);
  }
  const shaped: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key.length > MAX_KEY_CHARS || !KEY.test(key) || isInjectedLabel(key)) {
      continue;
    }
    const next = inferShape(item, depth + 1, budget);
    if (next !== undefined) shaped[key] = next;
  }
  return shaped;
}

function screenToken(text: string): string {
  return isInjectedLabel(text) ? WITHHELD_UNTRUSTED_TEXT : text;
}

function markText(text: string, budget: Budget): UntrustedText {
  return untrustedText(screenUntrustedText(take(text, budget)));
}

function take(text: string, budget: Budget): string {
  const read =
    text.length > budget.left ? text.slice(0, Math.max(budget.left, 0)) : text;
  budget.left -= read.length;
  return read;
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function compact(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.filter((item) => item !== undefined).map(compact);
  }
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, compact(item)]),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
