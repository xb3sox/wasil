import { createMiddleware } from "hono/factory";

const METHODS_WITHOUT_BODY = new Set(["GET", "HEAD"]);

/**
 * Builds a plain `Request` from another request's fields.
 *
 * Next.js route handlers receive the request wrapped in a `Proxy` (dynamic
 * usage tracking). `new Request(proxy, init)` brand-checks internal slots,
 * which a Proxy does not have, so it falls back to `String(proxy)` and fails
 * with "Failed to parse URL from [object Request]". Reading the public fields
 * works for a Proxy, a subclass, or a Request from another realm.
 */
export const rebuildRequest = (
  request: Request,
  init: { headers?: HeadersInit } = {},
): Request => {
  const method = request.method;
  const body = METHODS_WITHOUT_BODY.has(method.toUpperCase())
    ? null
    : request.body;

  return new Request(request.url, {
    method,
    headers: init.headers ?? request.headers,
    body,
    signal: request.signal,
    redirect: request.redirect,
    ...(body ? { duplex: "half" } : {}),
  } as RequestInit);
};

/**
 * Swaps the incoming request for a plain one before any middleware runs, so
 * code that re-wraps `c.req.raw` (e.g. Hono's `bodyLimit` for chunked bodies)
 * works under the Next.js route handler adapter.
 */
export const normalizeRequest = createMiddleware(async (c, next) => {
  c.req.raw = rebuildRequest(c.req.raw);
  await next();
});
