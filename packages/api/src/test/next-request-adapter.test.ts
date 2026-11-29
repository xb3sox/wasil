import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { describe, expect, it } from "vitest";

import { normalizeRequest, rebuildRequest } from "../utils/request";
import { nextRouteHandlerRequest } from "./next-request";

const chunkedBody = (text: string) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
  });

// A body without content-length makes Hono's bodyLimit re-wrap c.req.raw.
const chunkedRequest = (method: string, text: string) =>
  nextRouteHandlerRequest(
    new Request("http://localhost:3000/api/echo", {
      method,
      headers: { "content-type": "application/json" },
      body: chunkedBody(text),
      duplex: "half",
    } as RequestInit),
  );

const app = (withNormalize: boolean) => {
  const router = new Hono();
  if (withNormalize) router.use(normalizeRequest);
  return router
    .use(bodyLimit({ maxSize: 16, onError: (c) => c.text("too large", 413) }))
    .on(["POST", "DELETE"], "/api/echo", async (c) =>
      c.text(await c.req.text()),
    );
};

describe("Next.js route handler requests", () => {
  it("cannot be re-wrapped with new Request(raw, init)", () => {
    const proxied = nextRouteHandlerRequest(new Request("http://localhost/x"));
    expect(proxied).toBeInstanceOf(Request);
    // The message differs by Node/undici version ("Failed to parse URL from
    // [object Request]" or "Cannot read private member #state").
    expect(() => new Request(proxied, {})).toThrow(TypeError);
  });

  it("fails in bodyLimit without normalizeRequest", async () => {
    let error: unknown;
    const res = await app(false)
      .onError((err, c) => {
        error = err;
        return c.text("error", 500);
      })
      .fetch(chunkedRequest("DELETE", "{}"));
    expect(res.status).toBe(500);
    expect(error).toBeInstanceOf(TypeError);
  });

  it("passes bodyLimit once normalized", async () => {
    const res = await app(true).fetch(chunkedRequest("DELETE", '{"a":1}'));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('{"a":1}');
  });

  it("still enforces the body limit once normalized", async () => {
    const res = await app(true).fetch(
      chunkedRequest("POST", JSON.stringify({ long: "x".repeat(32) })),
    );
    expect(res.status).toBe(413);
  });

  it("rebuildRequest keeps method, url, headers, body and signal", async () => {
    const controller = new AbortController();
    const proxied = nextRouteHandlerRequest(
      new Request("http://localhost/api/auth/sign-in/email?x=1", {
        method: "POST",
        headers: { "x-a": "1" },
        body: "hello",
        signal: controller.signal,
      }),
    );

    const rebuilt = rebuildRequest(proxied, { headers: { "x-b": "2" } });

    expect(rebuilt.method).toBe("POST");
    expect(rebuilt.url).toBe("http://localhost/api/auth/sign-in/email?x=1");
    expect(rebuilt.headers.get("x-a")).toBeNull();
    expect(rebuilt.headers.get("x-b")).toBe("2");
    expect(await rebuilt.text()).toBe("hello");
    controller.abort();
    expect(rebuilt.signal.aborted).toBe(true);
  });

  it("rebuildRequest drops the body for GET", () => {
    const rebuilt = rebuildRequest(
      nextRouteHandlerRequest(new Request("http://localhost/api/status")),
    );
    expect(rebuilt.method).toBe("GET");
    expect(rebuilt.body).toBeNull();
  });
});
