/**
 * Structural prompt-injection defense (issue #630): once untrusted content
 * (a knowledge source, an attachment summary, a tool or web result, or an
 * earlier assistant turn that may repeat one) is in the turn, a tool call
 * runs only if every identifier in its arguments (numbers of two or more
 * digits, codes with digits, emails, domains) is one the visitor's own
 * messages or the owner's instructions hold. A call that carries an id or
 * an address only untrusted content supplied is one the visitor did not ask
 * for, whatever the content's wording, so it is denied without running.
 * Pure; no model calls.
 */

import { normalizeForInjectionScan } from "./injection-guard";

/** A call denied because its arguments came from untrusted content. */
export const UNTRUSTED_ARGUMENTS_ERROR = "tool.untrusted_arguments";

const EMAIL_PATTERN =
  /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){1,8}/gu;
const DOMAIN_PATTERN =
  /(?<![\p{L}\p{N}@.-])(?:[\p{L}\p{N}-]{1,63}\.){1,8}\p{L}{2,24}(?![\p{L}\p{N}-])/gu;
/** A word of letters and digits with at least two digits: ids, codes. */
const CODE_PATTERN = /[\p{L}\p{N}]{2,64}/gu;
const DIGITS = /\d{2,}/g;
/**
 * Separators a person writes inside a phone or order number ("050-123
 * 4567") or a code ("A-4242"); a space joins digits only.
 */
const SEPARATOR =
  /(?<=\p{N})[\s.()-]{1,3}(?=\p{N})|(?<=\p{L})[-_](?=\p{N})|(?<=\p{N})[-_](?=\p{L})/gu;
const PERSIAN_DIGITS = /[۰-۹]/g;
const MAX_DEPTH = 8;
/** Argument text read per value; longer values are read up to here. */
const MAX_VALUE_CHARS = 8000;

export type ToolCallDecision =
  | { allowed: true }
  | { allowed: false; ungrounded: string[] };

/** Whether untrusted content has reached the model this turn. */
export interface TurnTaint {
  isTainted: () => boolean;
  /** Untrusted content (a tool or web result) just reached the model. */
  mark: () => void;
}

export function createTurnTaint(initial: boolean): TurnTaint {
  let tainted = initial;
  return {
    isTainted: () => tainted,
    mark: () => {
      tainted = true;
    },
  };
}

/** What a tool set needs to apply the policy. */
export interface ToolCallProvenance {
  taint: TurnTaint;
  /** The visitor's messages and the owner's instructions. */
  trustedText: string;
}

/** The identifiers in a call's argument values, folded, without repeats. */
export function argumentIdentifiers(args: unknown): string[] {
  const found = new Set<string>();
  for (const value of leaves(args, 0)) {
    for (const id of identifiersIn(value, { withRawForms: false })) {
      found.add(id);
    }
  }
  return [...found];
}

export function checkToolCallProvenance(input: {
  tainted: boolean;
  trustedText: string;
  args: unknown;
}): ToolCallDecision {
  if (!input.tainted) return { allowed: true };
  const trusted = new Set(
    identifiersIn(input.trustedText, { withRawForms: true }),
  );
  const ungrounded = argumentIdentifiers(input.args).filter(
    (id) => !trusted.has(id),
  );
  return ungrounded.length === 0
    ? { allowed: true }
    : { allowed: false, ungrounded };
}

/** The policy for one call, from the turn's provenance (none: allowed). */
export function decideToolCall(
  provenance: ToolCallProvenance | undefined,
  args: unknown,
): ToolCallDecision {
  if (!provenance) return { allowed: true };
  return checkToolCallProvenance({
    tainted: provenance.taint.isTainted(),
    trustedText: provenance.trustedText,
    args,
  });
}

/**
 * Whole identifiers (never substrings of one) in the text, folded; digits
 * and codes with separators joined ("050-123 4567", "A-4242"). With
 * `withRawForms`, each separated part counts too, so trusted text grounds
 * both "0501234567" and "050".
 */
function identifiersIn(
  value: string,
  options: { withRawForms: boolean },
): string[] {
  const folded = normalizeForInjectionScan(decodePercent(value)).replace(
    PERSIAN_DIGITS,
    (d) => String(d.charCodeAt(0) - 0x06f0),
  );
  const found: string[] = [];
  for (const pattern of [EMAIL_PATTERN, DOMAIN_PATTERN]) {
    for (const match of folded.matchAll(pattern)) found.push(match[0]);
  }
  const forms = options.withRawForms
    ? [folded, folded.replace(SEPARATOR, "")]
    : [folded.replace(SEPARATOR, "")];
  for (const form of forms) {
    for (const match of form.matchAll(DIGITS)) found.push(match[0]);
    for (const match of form.matchAll(CODE_PATTERN)) {
      const word = match[0];
      if ((word.match(/\d/g) ?? []).length >= 2 && /\p{L}/u.test(word)) {
        found.push(word);
      }
    }
  }
  return found;
}

function decodePercent(value: string): string {
  if (!value.includes("%")) return value;
  try {
    return `${value} ${decodeURIComponent(value)}`;
  } catch {
    return value;
  }
}

function leaves(value: unknown, depth: number): string[] {
  if (typeof value === "string") return [value.slice(0, MAX_VALUE_CHARS)];
  if (typeof value === "number" || typeof value === "bigint") {
    return [String(value)];
  }
  if (value === null || typeof value !== "object" || depth >= MAX_DEPTH) {
    return [];
  }
  return Object.values(value).flatMap((item) => leaves(item, depth + 1));
}
