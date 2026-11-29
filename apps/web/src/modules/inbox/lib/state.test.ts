import { describe, expect, it } from "vitest";

import {
  actionsFor,
  contactLabel,
  errorKeyFor,
  handlingStateOf,
  replyAccessFor,
  systemEventKey,
} from "./state";

describe("inbox state rules", () => {
  it("enables only the transitions the handoff table allows", () => {
    expect(actionsFor("active")).toEqual({
      takeover: true,
      resumeAi: false,
      resolve: true,
      reopen: false,
    });
    expect(actionsFor("waiting")).toEqual({
      takeover: true,
      resumeAi: true,
      resolve: true,
      reopen: false,
    });
    expect(actionsFor("human_handling")).toEqual({
      takeover: false,
      resumeAi: true,
      resolve: true,
      reopen: false,
    });
    // An external provider owns escalated threads: nothing local applies.
    expect(actionsFor("escalated")).toEqual({
      takeover: false,
      resumeAi: false,
      resolve: false,
      reopen: false,
    });
    expect(actionsFor("closed")).toEqual({
      takeover: false,
      resumeAi: false,
      resolve: false,
      reopen: true,
    });
  });

  it("allows replies only while a human handles, or takes over a waiting one", () => {
    expect(replyAccessFor("human_handling")).toBe("allowed");
    expect(replyAccessFor("waiting")).toBe("takeover");
    expect(replyAccessFor("active")).toBe("blocked_ai");
    expect(replyAccessFor("closed")).toBe("blocked_closed");
    expect(replyAccessFor("escalated")).toBe("blocked_external");
  });

  it("maps status to the handling state shown on rows", () => {
    expect(handlingStateOf("active")).toBe("ai");
    expect(handlingStateOf("waiting")).toBe("waiting");
    expect(handlingStateOf("human_handling")).toBe("human");
    expect(handlingStateOf("escalated")).toBe("external");
  });

  it("falls back through contact name, email, phone, title", () => {
    const base = { contact: null, title: null };
    expect(contactLabel(base, "Guest")).toBe("Guest");
    expect(contactLabel({ ...base, title: "Order" }, "Guest")).toBe("Order");
    expect(
      contactLabel(
        { title: "x", contact: { name: " ", email: null, phone: "+966" } },
        "Guest",
      ),
    ).toBe("+966");
  });

  it("maps API failures to translation keys", () => {
    expect(errorKeyFor({ status: 403 })).toBe("errorForbidden");
    expect(
      errorKeyFor({ status: 409, code: "conversation.invalid_transition" }),
    ).toBe("errorConflict");
    expect(
      errorKeyFor({ status: 409, code: "conversation.not_human_handled" }),
    ).toBe("errorNotHumanHandled");
    expect(errorKeyFor({ status: 422, code: "inbox.invalid_assignee" })).toBe(
      "errorInvalidAssignee",
    );
    expect(errorKeyFor({ status: 500 })).toBe("errorGeneric");
  });

  it("attributes reopen events to the right actor", () => {
    const visitorText =
      "Conversation reopened by a new visitor message. AI replies resumed.";
    const staffText =
      "Conversation reopened by a teammate. AI replies resumed.";
    expect(systemEventKey(visitorText, null)).toBe("reopen");
    // Legacy staff reopen: same text, but the staff user is the sender.
    expect(systemEventKey(visitorText, "user_1")).toBe("reopenStaff");
    expect(systemEventKey(staffText, "user_1")).toBe("reopenStaff");
    expect(systemEventKey("AI replies resumed.", "user_1")).toBe("resumeAi");
    expect(systemEventKey("something else", null)).toBeUndefined();
  });
});
