/**
 * Tool-call policy within one chat turn (issue #630). Once untrusted content
 * is in the turn (a knowledge source or attachment summary in the prompt, or
 * a tool or web result the model read), an action call runs only if the
 * visitor asked for it: every free value it passes (string or number) is one
 * the visitor wrote. Enum and boolean values come from the action's own
 * schema, so they carry nothing in. A call that fails is denied without
 * running, whatever the injected text said: structural, not pattern-based.
 * Pure and synchronous; no model calls.
 */

import { normalizeForInjectionScan } from "./injection-guard";

import type { ToolParameterSchema } from "@workspace/db/schema";

/** Whether the turn has put untrusted content in front of the model yet. */
export interface TurnTaint {
  isTainted: () => boolean;
  /** Untrusted content reached the model (a tool or web result). */
  mark: () => void;
}

export function createTurnTaint(initiallyTainted: boolean): TurnTaint {
  let tainted = initiallyTainted;
  return {
    isTainted: () => tainted,
    mark: () => {
      tainted = true;
    },
  };
}

export interface ToolCallProvenance {
  /** Every free argument value is one the visitor wrote. */
  requested: boolean;
  /** Argument names whose values the visitor did not write. */
  unrequested: string[];
}

/** A shorter value must match a whole word, not part of one. */
const MIN_COMPACT_MATCH = 6;

/**
 * Whether the visitor wrote each free value of a call. A string value
 * matches when all its words are words the visitor wrote, or (for values of
 * six or more letters and digits) when it appears in the visitor's text with
 * spacing and punctuation ignored ("ABC-123" for "abc 123"). A number
 * matches a number the visitor wrote.
 */
export function checkToolCallProvenance(input: {
  args: Readonly<Record<string, unknown>>;
  inputSchema: ToolParameterSchema;
  visitorText: string;
}): ToolCallProvenance {
  const visitor = normalizeForInjectionScan(input.visitorText);
  const visitorWords = new Set(words(visitor));
  const visitorCompact = compact(visitor);
  const unrequested = Object.entries(input.args).flatMap(([name, value]) => {
    const type = input.inputSchema.properties[name]?.type;
    if (type === "boolean" || type === "enum") return [];
    if (value === undefined || value === null) return [];
    const raw = typeof value === "string" ? value : JSON.stringify(value);
    const text = normalizeForInjectionScan(raw);
    const valueWords = words(text);
    if (valueWords.length === 0) return [];
    if (valueWords.every((word) => visitorWords.has(word))) return [];
    const valueCompact = compact(text);
    if (
      typeof value === "string" &&
      valueCompact.length >= MIN_COMPACT_MATCH &&
      visitorCompact.includes(valueCompact)
    ) {
      return [];
    }
    return [name];
  });
  return { requested: unrequested.length === 0, unrequested };
}

function words(text: string): string[] {
  return text.match(/[\p{L}\p{N}]+/gu) ?? [];
}

function compact(text: string): string {
  return words(text).join("");
}
