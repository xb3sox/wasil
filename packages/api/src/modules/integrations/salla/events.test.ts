import { describe, expect, it } from "vitest";

import { parseSallaStoreEvent, sallaPhoneDigits } from "./events";

const NOW = new Date("2026-12-01T10:00:00.000Z");

const ORDER_CREATED = {
  event: "order.created",
  merchant: 1305146709,
  created_at: "Tue Dec 01 2026 13:00:27 GMT+0300",
  data: {
    id: 1820000001,
    reference_id: 21000001,
    status: { id: 1, name: "بإنتظار المراجعة", slug: "under_review" },
    amounts: { total: { amount: 230.5, currency: "SAR" } },
    customer: {
      id: 9,
      first_name: "Sara",
      last_name: "Ali",
      mobile: 555555555,
      mobile_code: "+966",
      email: "Sara@Example.com",
      city: "Riyadh",
    },
    items: [
      { name: "Rose box", quantity: 2 },
      { name: "Card", quantity: 1 },
    ],
    shipping: { address: { street: "never stored" } },
  },
};

const CART_ABANDONED = {
  event: "abandoned.cart",
  merchant: 1305146709,
  created_at: "2026-12-01T09:30:00Z",
  data: {
    id: 77,
    total: { amount: 120, currency: "SAR" },
    checkout_url: "https://ward.example/checkout/abc",
    customer: {
      id: 3,
      name: "Omar",
      mobile: "+966 50 111 2222",
      email: null,
    },
    items: [{ product_id: 1, quantity: 3 }],
  },
};

describe("parseSallaStoreEvent", () => {
  it("summarises a new order without its address or raw payload", () => {
    const event = parseSallaStoreEvent(ORDER_CREATED, NOW);

    expect(event).toEqual({
      type: "order_created",
      merchantId: "1305146709",
      resourceId: "1820000001",
      reference: "21000001",
      status: "under_review",
      total: 230.5,
      currency: "SAR",
      itemCount: 3,
      customerName: "Sara Ali",
      customerPhone: "966555555555",
      customerEmail: "sara@example.com",
      checkoutUrl: null,
      occurredAt: new Date("2026-12-01T10:00:27.000Z"),
    });
    expect(JSON.stringify(event)).not.toContain("never stored");
  });

  it("summarises an abandoned cart, and its update, as the same cart", () => {
    const cart = parseSallaStoreEvent(CART_ABANDONED, NOW);
    const update = parseSallaStoreEvent(
      { ...CART_ABANDONED, event: "abandoned.cart.update" },
      NOW,
    );

    expect(cart).toMatchObject({
      type: "cart_abandoned",
      resourceId: "77",
      reference: null,
      total: 120,
      itemCount: 3,
      customerName: "Omar",
      customerPhone: "966501112222",
      customerEmail: null,
      checkoutUrl: "https://ward.example/checkout/abc",
      occurredAt: new Date("2026-12-01T09:30:00.000Z"),
    });
    expect(update).toMatchObject({ type: "cart_abandoned", resourceId: "77" });
  });

  it("counts items sold by weight as whole items (the column is an integer)", () => {
    const cart = parseSallaStoreEvent(
      {
        ...CART_ABANDONED,
        data: {
          ...CART_ABANDONED.data,
          items: [{ quantity: 1.5 }, { quantity: 0.25 }, { quantity: 1e12 }],
        },
      },
      NOW,
    );
    expect(cart?.itemCount).toBe(1_000_000);

    const order = parseSallaStoreEvent(
      {
        ...ORDER_CREATED,
        data: {
          ...ORDER_CREATED.data,
          items: [{ quantity: 1.5 }, { quantity: 0.25 }],
        },
      },
      NOW,
    );
    expect(order?.itemCount).toBe(2);
  });

  it("keeps only an https checkout link", () => {
    const cart = parseSallaStoreEvent(
      {
        ...CART_ABANDONED,
        data: { ...CART_ABANDONED.data, checkout_url: "javascript:alert(1)" },
      },
      NOW,
    );
    expect(cart?.checkoutUrl).toBeNull();
  });

  it("falls back to the arrival time when Salla sends no readable time", () => {
    const event = parseSallaStoreEvent(
      { ...ORDER_CREATED, created_at: "not a date" },
      NOW,
    );
    expect(event?.occurredAt).toEqual(NOW);
  });

  it("ignores other events and malformed payloads", () => {
    expect(
      parseSallaStoreEvent({ ...ORDER_CREATED, event: "order.updated" }, NOW),
    ).toBeNull();
    expect(
      parseSallaStoreEvent({ event: "order.created", merchant: 1 }, NOW),
    ).toBeNull();
    expect(parseSallaStoreEvent(null, NOW)).toBeNull();
  });
});

describe("sallaPhoneDigits", () => {
  it("joins the country code and drops formatting and a 00 prefix", () => {
    expect(sallaPhoneDigits(555555555, "+966")).toBe("966555555555");
    expect(sallaPhoneDigits("+966555555555", "+966")).toBe("966555555555");
    expect(sallaPhoneDigits("00966 55 555 5555", null)).toBe("966555555555");
    expect(sallaPhoneDigits("", "+966")).toBeNull();
    expect(sallaPhoneDigits(null, "+966")).toBeNull();
  });
});
