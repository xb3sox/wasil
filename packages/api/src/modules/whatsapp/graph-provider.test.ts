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
