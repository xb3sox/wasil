import { describe, expect, it } from "vitest";

import { whatsappTextBody } from "./graph-provider";

const choices = (labels: string[]) =>
  labels.map((label, index) => ({ id: `b${index}`, label }));

/** Issue #494: a flow's quick replies as WhatsApp interactive replies. */
describe("whatsappTextBody", () => {
  it("sends plain text without choices", () => {
    expect(whatsappTextBody("Hello")).toEqual({
      type: "text",
      text: { body: "Hello", preview_url: false },
    });
  });

  it("sends up to 3 short choices as reply buttons", () => {
    expect(whatsappTextBody("Pick one", choices(["Yes", "No"]))).toEqual({
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: "Pick one" },
        action: {
          buttons: [
            { type: "reply", reply: { id: "b0", title: "Yes" } },
            { type: "reply", reply: { id: "b1", title: "No" } },
          ],
        },
      },
    });
  });

  it("sends 4 to 10 choices as a list, its button in the text's script", () => {
    const body = whatsappTextBody(
      "كيف نساعدك؟",
      choices(["أوقات العمل", "الشحن", "الإرجاع", "سؤال آخر"]),
    );
    expect(body).toMatchObject({
      type: "interactive",
      interactive: {
        type: "list",
        action: {
          button: "الخيارات",
          sections: [
            { rows: expect.arrayContaining([{ id: "b3", title: "سؤال آخر" }]) },
          ],
        },
      },
    });
    expect(
      whatsappTextBody("Pick", choices(["A", "B", "C", "D"])),
    ).toMatchObject({ interactive: { action: { button: "Options" } } });
  });

  it("sends an AI list or cards as a list message, a row's second line kept", () => {
    // Issue #510: a list stays a list even with 3 rows or fewer.
    const body = whatsappTextBody(
      "Which branch?",
      [
        { id: "c1", label: "Riyadh - Olaya", description: "9 am to 11 pm" },
        {
          id: "c2",
          label: "Jeddah - Tahlia Street branch",
          description: "x".repeat(80),
        },
      ],
      { asList: true },
    );
    expect(body).toEqual({
      type: "interactive",
      interactive: {
        type: "list",
        body: { text: "Which branch?" },
        action: {
          button: "Options",
          sections: [
            {
              rows: [
                {
                  id: "c1",
                  title: "Riyadh - Olaya",
                  description: "9 am to 11 pm",
                },
                {
                  id: "c2",
                  title: "Jeddah - Tahlia Street b",
                  description: "x".repeat(72),
                },
              ],
            },
          ],
        },
      },
    });
  });

  it("numbers the choices and their second lines in the text fallback", () => {
    const body = whatsappTextBody(
      "x".repeat(1025),
      [
        { id: "c1", label: "Desk lamp", description: "120 SAR" },
        { id: "c2", label: "Chair" },
      ],
      { asList: true },
    );
    expect(body.type === "text" && body.text.body).toMatch(
      /\n\n1\. Desk lamp — 120 SAR\n2\. Chair$/,
    );
  });

  it("falls back to numbered text past Meta's limits", () => {
    const many = choices(
      Array.from({ length: 11 }, (_, i) => `Option ${i + 1}`),
    );
    const body = whatsappTextBody("Pick", many);
    expect(body).toMatchObject({ type: "text" });
    expect(body.type === "text" && body.text.body).toContain("11. Option 11");
    const long = whatsappTextBody("x".repeat(1025), choices(["Yes"]));
    expect(long.type).toBe("text");
  });
});
