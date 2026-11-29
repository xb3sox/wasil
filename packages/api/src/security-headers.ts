import { createMiddleware } from "hono/factory";

/**
 * API responses are JSON (plus one plain unsubscribe page): they load nothing
 * and must never be framed. Set after `next()` so error and rate-limit
 * responses get it too. CORS is handled separately and stays as it is.
 */
export const API_CONTENT_SECURITY_POLICY =
  "default-src 'none'; frame-ancestors 'none'";

/**
 * hono-status-monitor's `/api/status` dashboard is an HTML page with inline
 * scripts and Chart.js from jsDelivr; it keeps working with framing denied.
 */
const STATUS_PAGE_POLICY = "frame-ancestors 'none'";

const trySetHeaders = (headers: Headers, policy: string) => {
  try {
    headers.set("Content-Security-Policy", policy);
    headers.set("X-Frame-Options", "DENY");
    return true;
  } catch {
    return false;
  }
};

export const apiSecurityHeaders = createMiddleware(async (c, next) => {
  await next();
  const policy =
    c.req.path === "/api/status" || c.req.path.startsWith("/api/status/")
      ? STATUS_PAGE_POLICY
      : API_CONTENT_SECURITY_POLICY;
  // Responses such as `Response.redirect()` have immutable headers.
  if (!trySetHeaders(c.res.headers, policy)) {
    c.res = new Response(c.res.body, c.res);
    trySetHeaders(c.res.headers, policy);
  }
});
