import { describe, expect, it } from "vitest";

import {
  groupNotifications,
  NOTIFICATION_PAGE,
  notificationHref,
  notificationKind,
  unreadSummary,
} from "./notifications";

const paths = {
  conversation: (id: string) => `/inbox/${id}`,
  leads: "/leads",
  appointments: "/appointments",
};

describe("notificationKind", () => {
  it("recognises a failed WhatsApp send by its stored title", () => {
    expect(
      notificationKind({
        type: "system",
        title: "A WhatsApp message could not be sent",
      }),
    ).toBe("sendFailed");
    expect(notificationKind({ type: "system", title: "Other" })).toBe("system");
    expect(notificationKind({ type: "lead", title: "New lead captured" })).toBe(
      "lead",
    );
  });
});

describe("notificationHref", () => {
  it("links to the thing the row is about", () => {
    expect(
      notificationHref({ type: "escalation", resourceRef: "c1" }, paths),
    ).toBe("/inbox/c1");
    expect(notificationHref({ type: "system", resourceRef: "c2" }, paths)).toBe(
      "/inbox/c2",
    );
    expect(notificationHref({ type: "lead", resourceRef: "l1" }, paths)).toBe(
      "/leads",
    );
    expect(
      notificationHref({ type: "appointment", resourceRef: "a1" }, paths),
    ).toBe("/appointments");
  });

  it("has no link without a target", () => {
    expect(
      notificationHref({ type: "system", resourceRef: null }, paths),
    ).toBeNull();
  });
});

describe("unreadSummary", () => {
  it("counts unread rows and flags a full page", () => {
    expect(unreadSummary([{ readAt: null }, { readAt: "2026-01-01" }])).toEqual(
      {
        count: 1,
        capped: false,
      },
    );
    const full = Array.from({ length: NOTIFICATION_PAGE }, () => ({
      readAt: null,
    }));
    expect(unreadSummary(full)).toEqual({
      count: NOTIFICATION_PAGE,
      capped: true,
    });
  });
});

const at = (day: number, hour: number) =>
  new Date(2026, 5, day, hour).toISOString();

describe("groupNotifications", () => {
  const now = new Date(2026, 5, 10, 15, 0).getTime();

  it("groups by local day, keeps order and drops empty groups", () => {
    const rows = [
      { id: "a", createdAt: at(10, 14) },
      { id: "b", createdAt: at(10, 1) },
      { id: "c", createdAt: at(9, 23) },
      { id: "d", createdAt: at(2, 9) },
    ];
    expect(
      groupNotifications(rows, now).map((g) => [
        g.id,
        g.items.map((i) => i.id),
      ]),
    ).toEqual([
      ["today", ["a", "b"]],
      ["yesterday", ["c"]],
      ["earlier", ["d"]],
    ]);
    expect(groupNotifications([rows[3]!], now).map((g) => g.id)).toEqual([
      "earlier",
    ]);
    expect(groupNotifications([], now)).toEqual([]);
  });
});
