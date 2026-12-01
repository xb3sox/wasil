import { describe, expect, it } from "vitest";

import { HttpException } from "@workspace/shared/utils";

import { resolveAndValidatePublicUrl } from "../modules/core/safe-http";

const failingResolver = (code: string) => (hostname: string) =>
  Promise.reject(
    Object.assign(new Error(`getaddrinfo ${code} ${hostname}`), { code }),
  );

describe("resolveAndValidatePublicUrl DNS failures", () => {
  it.each(["ENOTFOUND", "ENODATA", "EAI_NONAME", "EAI_NODATA"])(
    "turns %s into the typed dns_resolution_failed refusal",
    async (code) => {
      const result = resolveAndValidatePublicUrl(
        "https://no-such-site.invalid/",
        {},
        { resolveDns: failingResolver(code) },
      );
      await expect(result).rejects.toBeInstanceOf(HttpException);
      await expect(result).rejects.toMatchObject({
        status: 403,
        code: "ssrf.dns_resolution_failed",
      });
    },
  );

  it("keeps a resolver outage a server error (not a 'site not found')", async () => {
    const result = resolveAndValidatePublicUrl(
      "https://example.com/",
      {},
      { resolveDns: failingResolver("EAI_AGAIN") },
    );
    await expect(result).rejects.not.toBeInstanceOf(HttpException);
    await expect(result).rejects.toMatchObject({ code: "EAI_AGAIN" });
  });

  it("still blocks a name that resolves to a private address", async () => {
    await expect(
      resolveAndValidatePublicUrl(
        "https://internal.example/",
        {},
        { resolveDns: async () => [{ address: "10.0.0.5", family: 4 }] },
      ),
    ).rejects.toMatchObject({ code: "ssrf.blocked_private_ip" });
  });
});
