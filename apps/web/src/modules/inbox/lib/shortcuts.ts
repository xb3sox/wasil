/**
 * Inbox keyboard shortcuts as one pure resolver, so the guards (typing,
 * modifiers, open dialogs, key repeat) are testable without a DOM.
 *
 * Letters are matched by the typed character, and by the physical key only
 * when the layout produced a non-Latin character (Arabic layouts), so the
 * shortcuts keep working in both languages. No shortcut depends on text
 * direction. `/` (canned replies) is handled by the composer itself: it only
 * applies while the composer is focused, which the resolver treats as typing.
 */
export const SHORTCUTS = [
  { id: "next", keys: ["j"] },
  { id: "previous", keys: ["k"] },
  { id: "resolve", keys: ["e"] },
  { id: "assignMe", keys: ["a"] },
  { id: "reply", keys: ["r"] },
  { id: "note", keys: ["n"] },
  { id: "canned", keys: ["/"] },
  { id: "help", keys: ["?"] },
  { id: "escape", keys: ["Esc"] },
] as const;

export type ShortcutId = (typeof SHORTCUTS)[number]["id"];
export type GlobalShortcutId = Exclude<ShortcutId, "canned" | "escape">;

const LETTER_CODES: Record<string, GlobalShortcutId> = {
  KeyJ: "next",
  KeyK: "previous",
  KeyE: "resolve",
  KeyA: "assignMe",
  KeyR: "reply",
  KeyN: "note",
};
const LETTER_KEYS: Record<string, GlobalShortcutId> = {
  j: "next",
  k: "previous",
  e: "resolve",
  a: "assignMe",
  r: "reply",
  n: "note",
};
/** Latin and Arabic question marks. */
const QUESTION_MARKS = new Set(["?", "؟"]);

export interface ShortcutEvent {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
  defaultPrevented: boolean;
  isComposing?: boolean;
  target: unknown;
}

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const EDITABLE_ROLES = new Set(["textbox", "searchbox", "combobox"]);

/** Whether typing here is text entry, so a letter must not be a shortcut. */
export function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
  };
  if (el.tagName && EDITABLE_TAGS.has(el.tagName.toUpperCase())) return true;
  if (el.isContentEditable) return true;
  const role = el.getAttribute?.("role");
  return role ? EDITABLE_ROLES.has(role) : false;
}

/**
 * The shortcut an event stands for, or null when it must be left alone.
 * `blocked` is true while a dialog, menu or popover is open.
 */
export function resolveShortcut(
  event: ShortcutEvent,
  blocked: boolean,
): GlobalShortcutId | null {
  if (blocked || event.defaultPrevented || event.repeat || event.isComposing) {
    return null;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (isEditableTarget(event.target)) return null;

  if (QUESTION_MARKS.has(event.key)) return "help";
  if (event.shiftKey) return null;

  const typed = LETTER_KEYS[event.key.toLowerCase()];
  if (typed) return typed;
  // A non-Latin layout: fall back to the physical key.
  return /^[a-z]$/i.test(event.key) ? null : (LETTER_CODES[event.code] ?? null);
}
