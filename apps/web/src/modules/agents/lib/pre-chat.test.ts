import { describe, expect, it } from "vitest";

import {
  createPreChatStore,
  DEFAULT_PRE_CHAT_SETTING,
  hasEnabledField,
  preChatRefusalFromResponse,
  preChatPayload,
  preChatSettingSchema,
  publicPreChatFormSchema,
  validatePreChat,
} from "./pre-chat";

const fields = [
  { key: "name" as const, required: true },
  { key: "phone" as const, required: false },
];

describe("hosted pre-chat form", () => {
  it("treats a malformed public form as no form", () => {
    expect(publicPreChatFormSchema.parse({ fields: [] })).toBeNull();
    expect(publicPreChatFormSchema.parse({ fields: "x" })).toBeNull();
    expect(publicPreChatFormSchema.parse(undefined)).toBeUndefined();
    expect(
      publicPreChatFormSchema.parse({
        fields: [{ key: "email", required: true }],
      }),
    ).toEqual({ fields: [{ key: "email", required: true }] });
  });

  it("validates like the server", () => {
    expect(validatePreChat(fields, {})).toEqual({ name: "required" });
    expect(validatePreChat(fields, { name: "Sara", phone: "123" })).toEqual({
      phone: "invalid",
    });
    expect(
      validatePreChat(fields, { name: "Sara", phone: "050 123 4567" }),
    ).toEqual({});
  });

  it("sends only enabled, non-empty, trimmed fields", () => {
    expect(
      preChatPayload(fields, {
        name: " Sara ",
        phone: "  ",
        email: "not-asked@example.com",
      }),
    ).toEqual({ name: "Sara" });
  });

  it("reads the server's 422: the owner's current form and its problems", () => {
    expect(
      preChatRefusalFromResponse({
        code: "widget.prechat_invalid",
        form: { fields: [{ key: "email", required: true }] },
        errors: { email: "invalid" },
      }),
    ).toEqual({
      fields: [{ key: "email", required: true }],
      errors: { email: "invalid" },
    });
    expect(
      preChatRefusalFromResponse({ code: "x", form: { fields: [] } }),
    ).toBeNull();
    expect(preChatRefusalFromResponse(null)).toBeNull();
  });

  it("defaults to off; a saved malformed setting reads as unset", () => {
    expect(DEFAULT_PRE_CHAT_SETTING.enabled).toBe(false);
    expect(hasEnabledField(DEFAULT_PRE_CHAT_SETTING)).toBe(true);
    expect(preChatSettingSchema.parse({ enabled: "yes" })).toBeNull();
  });
});

describe("pre-chat details", () => {
  it("accepts Saudi landlines in local form", () => {
    expect(
      validatePreChat([{ key: "phone", required: true }], {
        phone: "011 234 5678",
      }),
    ).toEqual({});
  });
});

describe("hosted pre-chat answers store", () => {
  it("sends answers until stored; a new conversation sends them again", () => {
    const store = createPreChatStore();
    expect(store.toSend()).toBeNull();
    store.set({ name: "Sara" });
    expect(store.toSend()).toEqual({ name: "Sara" });
    store.markStored();
    expect(store.toSend()).toBeNull();
    store.resend();
    expect(store.toSend()).toEqual({ name: "Sara" });
  });
});
