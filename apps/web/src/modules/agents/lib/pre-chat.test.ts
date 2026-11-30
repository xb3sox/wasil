import { describe, expect, it } from "vitest";

import {
  createPreChatStore,
  DEFAULT_PRE_CHAT_SETTING,
  hasEnabledField,
  mergeErrorFields,
  preChatErrorFromResponse,
  preChatPayload,
  prepareConversationStart,
  preChatSettingSchema,
  publicPreChatFormSchema,
  resolvePreChatSubmit,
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

describe("submitting the hosted form after the owner changed it", () => {
  const name = { key: "name" as const, required: true };
  const email = { key: "email" as const, required: true };

  it("a form turned off starts the chat and sends nothing", () => {
    expect(resolvePreChatSubmit([email], [], { email: "" })).toEqual({
      kind: "start",
      fields: [],
      payload: {},
    });
    expect(
      resolvePreChatSubmit([email], [], { email: "sara@example.com" }),
    ).toEqual({ kind: "start", fields: [], payload: {} });
  });

  it("a field turned off is not sent", () => {
    expect(
      resolvePreChatSubmit([name, email], [name], {
        name: "Sara",
        email: "sara@example.com",
      }),
    ).toEqual({ kind: "stay", fields: [name] });
  });

  it("an added optional field is shown before starting", () => {
    const phone = { key: "phone" as const, required: false };
    expect(
      resolvePreChatSubmit([name], [name, phone], { name: "Sara" }),
    ).toEqual({ kind: "stay", fields: [name, phone] });
  });

  it("unchanged or unreadable config validates as usual", () => {
    expect(resolvePreChatSubmit([name], [name], {})).toEqual({
      kind: "errors",
      fields: [name],
      errors: { name: "required" },
    });
    expect(resolvePreChatSubmit([name], null, { name: " Sara " })).toEqual({
      kind: "start",
      fields: [name],
      payload: { name: "Sara" },
    });
  });
});

describe("starting a hosted conversation with stored answers", () => {
  const name = { key: "name" as const, required: true };
  const email = { key: "email" as const, required: false };
  const answers = {
    fields: [name, email],
    values: { name: "Sara", email: "sara@example.com" },
  };

  it("sends the answers when the owner's fields are unchanged", () => {
    expect(prepareConversationStart(answers, [name, email])).toEqual({
      kind: "send",
      payload: answers.values,
    });
  });

  it("fails closed when the config cannot be read", () => {
    expect(prepareConversationStart(answers, null)).toEqual({
      kind: "send",
      payload: {},
    });
  });

  it("shows a form enabled after the page loaded, even with no answers", () => {
    expect(prepareConversationStart(null, [email])).toEqual({
      kind: "review",
      fields: [email],
    });
    expect(prepareConversationStart(null, [])).toEqual({
      kind: "send",
      payload: {},
    });
  });

  it("sends nothing once the form is off", () => {
    expect(prepareConversationStart(answers, [])).toEqual({
      kind: "send",
      payload: {},
    });
  });

  it("goes back to the form when the fields changed (a disabled field is never sent)", () => {
    expect(prepareConversationStart(answers, [name])).toEqual({
      kind: "review",
      fields: [name],
    });
  });

  it("the store forgets what to send once stored, and empty sends nothing", () => {
    const store = createPreChatStore();
    store.setAnswers(answers);
    expect(store.pending()).toBeNull();
    store.setPending({ name: "Sara" });
    expect(store.pending()).toEqual({ name: "Sara" });
    store.setPending({});
    expect(store.pending()).toBeNull();
  });
});
