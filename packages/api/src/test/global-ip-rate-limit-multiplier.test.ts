import { describe, expect, it } from "vitest";

import { env } from "../env";
import {
  GLOBAL_IP_LIMIT_PER_MINUTE,
  scaleGlobalIpLimit,
} from "../modules/abuse/rate-limiter";

describe("scaleGlobalIpLimit", () => {
  const local = "http://localhost:3000";

  it("keeps the production limit by default", () => {
    expect(env.IP_RATE_LIMIT_MULTIPLIER).toBe(1);
    expect(GLOBAL_IP_LIMIT_PER_MINUTE).toBe(300);
    expect(scaleGlobalIpLimit(300, 1, local)).toBe(300);
    expect(scaleGlobalIpLimit(300, 1, "https://app.example.com")).toBe(300);
  });

  it("multiplies the limit for a local app", () => {
    expect(scaleGlobalIpLimit(300, 10, local)).toBe(3000);
    expect(scaleGlobalIpLimit(300, 10, "http://127.0.0.1:3101")).toBe(3000);
    expect(scaleGlobalIpLimit(300, 10, "http://[::1]:3000")).toBe(3000);
  });

  it("ignores the multiplier for a non-local or missing app URL", () => {
    for (const url of [
      "https://app.example.com",
      "https://localhost.evil.com",
      "http://127.0.0.1.nip.io",
      "nope",
      undefined,
    ]) {
      expect(scaleGlobalIpLimit(300, 10, url)).toBe(300);
    }
  });
});
