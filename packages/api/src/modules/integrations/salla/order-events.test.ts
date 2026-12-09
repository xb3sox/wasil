import { describe, expect, it } from "vitest";

import orderCreated from "./fixtures/order-created.json";
import orderShipped from "./fixtures/order-shipment-created.json";
import {
  parseSallaOrderEvent,
  sallaOrderEventKey,
  sallaOrderPhone,
  sallaOrderValues,
} from "./order-events";

import type { SallaOrder } from "./order-events";

const parsed = (payload: unknown) => {
  const event = parseSallaOrderEvent(payload);
  if (!event) throw new Error("not an order event");
  return event;
};

const withCustomer = (customer: Record<string, unknown> | null): SallaOrder =>
  parsed({
    ...orderCreated,
    data: { ...orderCreated.data, customer },
  }).order;

describe("parseSallaOrderEvent", () => {
  it("reads order.created and order.shipment.created, nothing else", () => {
    expect(parsed(orderCreated)).toMatchObject({
      event: "order.created",
      merchantId: "1305146709",
      order: { id: "1820000001" },
    });
    expect(parsed(orderShipped).event).toBe("order.shipment.created");
    expect(
      parseSallaOrderEvent({ ...orderCreated, event: "order.updated" }),
    ).toBeNull();
    expect(
      parseSallaOrderEvent({ ...orderCreated, event: "abandoned.cart" }),
    ).toBeNull();
    expect(
      parseSallaOrderEvent({ event: "order.created", merchant: 1, data: {} }),
    ).toBeNull();
    expect(parseSallaOrderEvent(null)).toBeNull();
  });

  it("keys an event by store, event and order", () => {
    expect(
      sallaOrderEventKey("1305146709", "order.created", "1820000001"),
    ).toBe("salla:1305146709:order.created:1820000001");
  });
});

describe("sallaOrderPhone", () => {
  it("joins Salla's national number and calling code as E.164", () => {
    expect(sallaOrderPhone(parsed(orderCreated).order)).toBe("+966555555555");
    expect(
      sallaOrderPhone(
        withCustomer({ mobile: "0555555555", mobile_code: "966" }),
      ),
    ).toBe("+966555555555");
    expect(sallaOrderPhone(withCustomer({ mobile: "+971 50 123 4567" }))).toBe(
      "+971501234567",
    );
    expect(sallaOrderPhone(withCustomer({ mobile: "٠٠٩٦٦٥٥٥٥٥٥٥٥٥" }))).toBe(
      "+966555555555",
    );
  });

  it("never guesses a country, and needs a number", () => {
    expect(sallaOrderPhone(withCustomer({ mobile: "0555555555" }))).toBeNull();
    expect(
      sallaOrderPhone(withCustomer({ mobile: null, mobile_code: "+966" })),
    ).toBeNull();
    expect(sallaOrderPhone(withCustomer(null))).toBeNull();
  });
});

describe("sallaOrderValues", () => {
  it("fills a new order's values", () => {
    expect(sallaOrderValues(parsed(orderCreated).order, "Contact")).toEqual({
      customer_name: "Sara",
      order_number: "#21000001",
      order_total: "230.50 SAR",
      order_status_url: "https://ward.example/order/1820000001",
      tracking_number: null,
      tracking_url: null,
    });
  });

  it("fills a shipped order's tracking from its latest shipment", () => {
    expect(sallaOrderValues(parsed(orderShipped).order, null)).toMatchObject({
      tracking_number: "SMSA846984645",
      tracking_url: "https://track.example.com/SMSA846984645",
    });
  });

  it("falls back to the contact's name, and drops what is not usable", () => {
    const order = parsed({
      ...orderCreated,
      data: {
        ...orderCreated.data,
        reference_id: null,
        urls: { customer: "http://insecure.example/o/1" },
        amounts: { total: { amount: 12.345, currency: "KWD" } },
        customer: { first_name: " ", mobile: 1 },
        shipping: { shipment: { tracking_link: "javascript:alert(1)" } },
      },
    }).order;
    expect(sallaOrderValues(order, "Huda")).toMatchObject({
      customer_name: "Huda",
      order_number: "#1820000001",
      order_total: "12.345 KWD",
      order_status_url: null,
      tracking_url: null,
    });
  });
});
