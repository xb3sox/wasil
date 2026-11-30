import { describe, expect, it } from "vitest";

import { isEditableTarget, resolveShortcut } from "./shortcuts";

import type { ShortcutEvent } from "./shortcuts";

const body = { tagName: "BODY" };
const press = (overrides: Partial<ShortcutEvent> = {}): ShortcutEvent => ({
  key: "j",
  code: "KeyJ",
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  defaultPrevented: false,
  target: body,
  ...overrides,
});

describe("resolveShortcut", () => {
  it("maps each letter to its action", () => {
    const keys = { j: "next", k: "previous", e: "resolve", a: "assignMe" };
    for (const [key, id] of Object.entries(keys)) {
      expect(
        resolveShortcut(press({ key, code: `Key${key.toUpperCase()}` }), false),
      ).toBe(id);
    }
    expect(resolveShortcut(press({ key: "r", code: "KeyR" }), false)).toBe(
      "reply",
    );
    expect(resolveShortcut(press({ key: "n", code: "KeyN" }), false)).toBe(
      "note",
    );
  });

  it("never fires while typing", () => {
    for (const target of [
      { tagName: "INPUT" },
      { tagName: "textarea" },
      { tagName: "SELECT" },
      { tagName: "DIV", isContentEditable: true },
      { tagName: "DIV", getAttribute: () => "combobox" },
    ]) {
      expect(resolveShortcut(press({ target }), false)).toBeNull();
    }
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget({ tagName: "BUTTON" })).toBe(false);
  });

  it("ignores events with a modifier, repeats, composition and handled keys", () => {
    expect(resolveShortcut(press({ ctrlKey: true }), false)).toBeNull();
    expect(resolveShortcut(press({ metaKey: true }), false)).toBeNull();
    expect(resolveShortcut(press({ altKey: true }), false)).toBeNull();
    expect(
      resolveShortcut(press({ shiftKey: true, key: "J" }), false),
    ).toBeNull();
    expect(resolveShortcut(press({ repeat: true }), false)).toBeNull();
    expect(resolveShortcut(press({ isComposing: true }), false)).toBeNull();
    expect(
      resolveShortcut(press({ defaultPrevented: true }), false),
    ).toBeNull();
  });

  it("stays quiet while a dialog or menu is open", () => {
    expect(resolveShortcut(press(), true)).toBeNull();
    expect(
      resolveShortcut(press({ key: "?", code: "Slash" }), true),
    ).toBeNull();
  });

  it("opens help with the Latin or Arabic question mark, with or without Shift", () => {
    expect(
      resolveShortcut(
        press({ key: "?", code: "Slash", shiftKey: true }),
        false,
      ),
    ).toBe("help");
    expect(
      resolveShortcut(press({ key: "؟", code: "KeyM", shiftKey: true }), false),
    ).toBe("help");
  });

  it("works on an Arabic layout through the physical key", () => {
    expect(
      resolveShortcut(press({ key: "ا", code: "KeyH" }), false),
    ).toBeNull();
    expect(resolveShortcut(press({ key: "ا", code: "KeyJ" }), false)).toBe(
      "next",
    );
  });

  it("does not steal a Latin letter that sits on another shortcut's key", () => {
    // AZERTY: the physical J key can type "q"; that is not a shortcut.
    expect(
      resolveShortcut(press({ key: "q", code: "KeyJ" }), false),
    ).toBeNull();
  });
});
