import { describe, expect, it } from "vitest";
import {
  agentActionsSchema,
  agentWidgetConfigSchema,
  assertAllowedOrigin,
  customActionSchema,
  genPublicId,
  validateForPublish,
  widgetCorsHeaders,
} from "@/lib/server/agent-utils";
import { HttpError } from "@/lib/server/http";

/**
 * ISSUE-031 unit suite — agent config validators + widget origin/CORS gate.
 * Pins: src/lib/server/agent-utils.ts:26-54 (customActionSchema,
 * agentActionsSchema), :56-79 (agentWidgetConfigSchema), :99-108
 * (validateForPublish), :131-141 (genPublicId CSPRNG publicId),
 * :159-176 (assertAllowedOrigin), :185-208 (widgetCorsHeaders).
 */

const req = (headers: Record<string, string>) => ({
  headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
});

describe("validateForPublish (agent-utils.ts:99)", () => {
  const valid = {
    name: "وكيل العطور",
    purpose: "SUPPORT",
    defaultLanguage: "ar",
    tone: "SAUDI",
    responseLength: "BALANCED",
    temperature: 0.4,
    actions: {},
    widgetConfig: {},
    allowedOrigins: [],
  };

  it("accepts a fully valid config", () => {
    expect(validateForPublish(valid)).toEqual([]);
  });

  it("rejects blank names", () => {
    expect(validateForPublish({ ...valid, name: "   " })).toContain("اسم الوكيل مطلوب");
  });

  it("rejects invalid purpose / language / tone / length", () => {
    expect(validateForPublish({ ...valid, purpose: "MAGIC" })).toContain("هدف الوكيل غير صالح");
    expect(validateForPublish({ ...valid, defaultLanguage: "fr" })).toContain("لغة الوكيل غير صالحة");
    expect(validateForPublish({ ...valid, tone: "SARCASTIC" })).toContain("النبرة غير صالحة");
    expect(validateForPublish({ ...valid, responseLength: "HUGE" })).toContain("طول الرد غير صالح");
  });

  it("rejects out-of-range temperature", () => {
    expect(validateForPublish({ ...valid, temperature: 1.5 })).toContain("درجة الإبداع غير صالحة");
    expect(validateForPublish({ ...valid, temperature: -0.1 })).toContain("درجة الإبداع غير صالحة");
  });
});

describe("genPublicId (agent-utils.ts:131)", () => {
  it("is 12 chars from the unambiguous base32 alphabet", () => {
    for (let i = 0; i < 50; i++) {
      expect(genPublicId()).toMatch(/^[a-z2-7]{12}$/);
    }
  });

  it("is CSPRNG-backed — no collisions across a sample", () => {
    const ids = new Set(Array.from({ length: 500 }, () => genPublicId()));
    expect(ids.size).toBe(500);
  });
});

describe("assertAllowedOrigin (agent-utils.ts:159)", () => {
  const allowList = JSON.stringify(["https://shop.example.sa"]);

  it("allows everything when the allowlist is empty (public embed default)", () => {
    expect(() => assertAllowedOrigin("[]", req({ origin: "https://evil.example" }))).not.toThrow();
  });

  it("allows non-browser clients that send neither Origin nor Referer", () => {
    expect(() => assertAllowedOrigin(allowList, req({}))).not.toThrow();
  });

  it("allows an allowlisted origin and falls back to Referer", () => {
    expect(() =>
      assertAllowedOrigin(allowList, req({ origin: "https://shop.example.sa/widget" })),
    ).not.toThrow();
    expect(() =>
      assertAllowedOrigin(allowList, req({ referer: "https://shop.example.sa/page" })),
    ).not.toThrow();
  });

  it("rejects non-allowlisted origins with 403", () => {
    try {
      assertAllowedOrigin(allowList, req({ origin: "https://evil.example" }));
      expect.unreachable("must throw");
    } catch (e) {
      const err = e as HttpError;
      expect(err.status).toBe(403);
      expect(err.code).toBe("FORBIDDEN");
    }
  });

  it("fails closed on a present-but-unparseable Origin (sandboxed 'null')", () => {
    expect(() => assertAllowedOrigin(allowList, req({ origin: "null" }))).toThrowError(HttpError);
  });
});

describe("widgetCorsHeaders (agent-utils.ts:185)", () => {
  it("echoes the request origin when allowlisted", () => {
    const cors = widgetCorsHeaders(
      JSON.stringify(["https://shop.example.sa"]),
      req({ origin: "https://shop.example.sa" }),
    );
    expect(cors["access-control-allow-origin"]).toBe("https://shop.example.sa");
    expect(cors["access-control-allow-methods"]).toBe("GET, POST, OPTIONS");
  });

  it("omits access-control-allow-origin for unknown origins", () => {
    const cors = widgetCorsHeaders(
      JSON.stringify(["https://shop.example.sa"]),
      req({ origin: "https://evil.example" }),
    );
    expect(cors["access-control-allow-origin"]).toBeUndefined();
  });

  it("always advertises content-type + methods even without an Origin", () => {
    const cors = widgetCorsHeaders("[]", req({}));
    expect(cors["access-control-allow-headers"]).toBe("content-type");
    expect(cors["access-control-allow-methods"]).toBe("GET, POST, OPTIONS");
  });
});

describe("customActionSchema + agentActionsSchema (agent-utils.ts:26-54)", () => {
  const baseAction = {
    id: "action-1",
    name: "Check order",
    description: "Looks up an order status",
    method: "GET" as const,
    url: "https://api.example.sa/orders",
    triggerKeywords: ["طلبيتي"],
  };

  it("accepts a well-formed custom action", () => {
    expect(customActionSchema.safeParse(baseAction).success).toBe(true);
  });

  it("rejects non-HTTP(S) URLs (injected into LLM tool context)", () => {
    expect(customActionSchema.safeParse({ ...baseAction, url: "ftp://x" }).success).toBe(false);
    expect(customActionSchema.safeParse({ ...baseAction, url: "javascript:alert(1)" }).success).toBe(false);
  });

  it("caps headers at 5 entries (token-burn bound)", () => {
    const headers = Object.fromEntries(
      Object.entries(["h1", "h2", "h3", "h4", "h5", "h6"]).map((k) => [k, "v"]),
    );
    expect(customActionSchema.safeParse({ ...baseAction, headers }).success).toBe(false);
  });

  it("caps triggerKeywords at 1-10 items", () => {
    expect(customActionSchema.safeParse({ ...baseAction, triggerKeywords: [] }).success).toBe(false);
    expect(
      customActionSchema.safeParse({ ...baseAction, triggerKeywords: Array(11).fill("ab") }).success,
    ).toBe(false);
  });

  it("caps customActions at 3 per agent", () => {
    const four = Array.from({ length: 4 }, (_, i) => ({ ...baseAction, id: `a${i}` }));
    expect(agentActionsSchema.safeParse({ customActions: four }).success).toBe(false);
  });

  it("bounds appointmentServices at 50 entries", () => {
    expect(agentActionsSchema.safeParse({ appointmentServices: Array(51).fill("قصة") }).success).toBe(false);
  });
});

describe("agentWidgetConfigSchema (agent-utils.ts:56)", () => {
  it("accepts a bounded config and strips unknown keys", () => {
    const res = agentWidgetConfigSchema.safeParse({
      color: "#0f766e",
      delay: 5,
      suggestedPrompts: ["كم السعر؟"],
      rogueKey: "dropped",
    });
    expect(res.success).toBe(true);
    if (res.success && res.data) expect("rogueKey" in res.data).toBe(false);
  });

  it("rejects delay outside 0-60 and >4 suggested prompts", () => {
    expect(agentWidgetConfigSchema.safeParse({ delay: 61 }).success).toBe(false);
    expect(agentWidgetConfigSchema.safeParse({ delay: -1 }).success).toBe(false);
    expect(agentWidgetConfigSchema.safeParse({ suggestedPrompts: Array(5).fill("مرحبا") }).success).toBe(false);
  });
});
