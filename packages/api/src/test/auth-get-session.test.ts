import { describe, expect, it } from "vitest";

import { appRouter } from "../index";
import { nextRouteHandlerRequest } from "./next-request";

// Issue #166: in `next dev`, GET /api/auth/get-session answered 500
// "Failed to parse URL from [object Request]" because the auth router
// re-wrapped the Proxy Next.js hands route handlers (fixed in #172 by
// rebuilding the request from its fields).
describe("GET /api/auth/get-session through the Next.js route handler", () => {
  it("answers 200 for an anonymous visitor", async () => {
    const res = await appRouter.fetch(
      nextRouteHandlerRequest(
        new Request("http://localhost:3000/api/auth/get-session"),
      ),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toBeNull();
  });
});
