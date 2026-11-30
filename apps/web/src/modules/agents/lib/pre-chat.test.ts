import { describe, expect, it } from "vitest";

import {
  DEFAULT_PRE_CHAT_SETTING,
  hasEnabledField,
  mergeErrorFields,
  preChatErrorFromResponse,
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

  it("reads the server's field error", () => {
    expect(
      preChatErrorFromResponse({
        code: "widget.prechat_invalid",
        message: "email",
      }),
    ).toEqual({ email: "invalid" });
    expect(
      preChatErrorFromResponse({ code: "x", message: "email" }),
    ).toBeNull();
  });

  it("defaults to off; a saved malformed setting reads as unset", () => {
    expect(DEFAULT_PRE_CHAT_SETTING.enabled).toBe(false);
    expect(hasEnabledField(DEFAULT_PRE_CHAT_SETTING)).toBe(true);
    expect(preChatSettingSchema.parse({ enabled: "yes" })).toBeNull();
  });
});

describe("pre-chat fields the server asks for", () => {
  it("adds a field the page did not show; keeps known ones", () => {
    expect(
      mergeErrorFields([{ key: "name", required: true }], {
        email: "required",
      }),
    ).toEqual([
      { key: "name", required: true },
      { key: "email", required: true },
    ]);
    const same = [{ key: "name" as const, required: true }];
    expect(mergeErrorFields(same, { name: "required" })).toBe(same);
  });

  it("accepts Saudi landlines in local form", () => {
    expect(
      validatePreChat([{ key: "phone", required: true }], {
        phone: "011 234 5678",
      }),
    ).toEqual({});
  });
});
