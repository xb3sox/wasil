import { describe, expect, it } from "vitest";

import {
  parseHeaderBlock,
  parseInboundEmail,
  parseMailbox,
  parseMessageIds,
  replySubject,
  stripQuotedReply,
} from "./parse";
import { redactInboundToken } from "./router";

describe("email channel parsing (#108)", () => {
  it("parses mailboxes with and without display names", () => {
    expect(parseMailbox('"Sara Ali" <Sara@Example.com>')).toEqual({
      address: "sara@example.com",
      name: "Sara Ali",
    });
    expect(parseMailbox("sara@example.com")).toEqual({
      address: "sara@example.com",
      name: null,
    });
    expect(parseMailbox("not an address")).toBeNull();
  });

  it("extracts Message-IDs in order without duplicates", () => {
    expect(parseMessageIds("<a@x> <b@x>\n <a@x>")).toEqual(["<a@x>", "<b@x>"]);
    expect(parseMessageIds(["<a@x>", "<c@x>"])).toEqual(["<a@x>", "<c@x>"]);
    expect(parseMessageIds(undefined)).toEqual([]);
  });

  it("strips the quoted history of a reply", () => {
    const text = [
      "Thanks, what about Friday?",
      "",
      "On Mon, 1 Dec 2026 at 10:00, Support <help@shop.sa> wrote:",
      "> We open at 9.",
    ].join("\n");
    expect(stripQuotedReply(text)).toBe("Thanks, what about Friday?");
    expect(stripQuotedReply("> only quoted")).toBe("> only quoted");
  });

  it("prefixes reply subjects once", () => {
    expect(replySubject("Opening hours")).toBe("Re: Opening hours");
    expect(replySubject("RE: Opening hours")).toBe("RE: Opening hours");
  });

  it("parses the JSON shape", () => {
    const email = parseInboundEmail(
      {
        from: "Sara <sara@example.com>",
        subject: "Hours",
        text: "When do you open?",
        messageId: "abc@mail.example.com",
        inReplyTo: "<prev@shop.sa>",
        references: ["<root@shop.sa>", "<prev@shop.sa>"],
      },
      "json",
    );
    expect(email).toEqual({
      from: "sara@example.com",
      fromName: "Sara",
      subject: "Hours",
      text: "When do you open?",
      messageId: "<abc@mail.example.com>",
      inReplyTo: "<prev@shop.sa>",
      references: ["<root@shop.sa>", "<prev@shop.sa>"],
      isAutoSubmitted: false,
    });
    expect(
      parseInboundEmail({ from: "sara@example.com", text: "hi" }, "json"),
    ).toBeNull();
  });

  it("parses SendGrid-style form fields and their raw headers", () => {
    const headers = [
      "Message-ID: <new@mail.example.com>",
      "In-Reply-To: <sent@shop.sa>",
      "References: <root@shop.sa>",
      "  <sent@shop.sa>",
      "Auto-Submitted: auto-replied",
    ].join("\r\n");
    expect(parseHeaderBlock(headers).get("references")).toBe(
      "<root@shop.sa> <sent@shop.sa>",
    );
    const email = parseInboundEmail(
      {
        from: "sara@example.com",
        subject: "Re: Hours",
        text: "I am out of office",
        headers,
      },
      "form",
    );
    expect(email).toMatchObject({
      messageId: "<new@mail.example.com>",
      inReplyTo: "<sent@shop.sa>",
      references: ["<root@shop.sa>", "<sent@shop.sa>"],
      isAutoSubmitted: true,
    });
  });

  it("redacts the inbound token from request logs", () => {
    expect(
      redactInboundToken(
        "--> POST /api/channels/email/inbound/abc_DEF-123 200",
      ),
    ).toBe("--> POST /api/channels/email/inbound/[REDACTED] 200");
  });
});
