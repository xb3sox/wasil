import { createMiddleware } from "hono/factory";

/**
 * API responses are JSON (plus one plain unsubscribe page): they load nothing
 * and must never be framed. Set after `next()` so error and rate-limit
 * responses get it too. CORS is handled separately and stays as it is.
 */
export const API_CONTENT_SECURITY_POLICY =
  "default-src 'none'; frame-ancestors 'none'";

const trySetHeaders = (headers: Headers) => {
  try {
    headers.set("Content-Security-Policy", API_CONTENT_SECURITY_POLICY);
    headers.set("X-Frame-Options", "DENY");
    return true;
  } catch {
    return false;
  }
};

export const apiSecurityHeaders = createMiddleware(async (c, next) => {
  await next();
  // Responses such as `Response.redirect()` have immutable headers.
  if (!trySetHeaders(c.res.headers)) {
    c.res = new Response(c.res.body, c.res);
    trySetHeaders(c.res.headers);
  }
});
