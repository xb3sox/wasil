import { createMiddleware } from "hono/factory";

/**
 * API responses are JSON (plus one plain unsubscribe page): they load nothing
 * and must never be framed. Set after `next()` so error and rate-limit
 * responses get it too. CORS is handled separately and stays as it is.
 */
export const API_CONTENT_SECURITY_POLICY =
  "default-src 'none'; frame-ancestors 'none'";

/**
 * hono-status-monitor's dashboard (`GET /api/status`) is an HTML page with
 * inline scripts and `onclick` handlers (no nonce support) that loads two
 * pinned Chart.js files and polls `/api/status/api/metrics`. Allow exactly
 * that; its JSON endpoint keeps the deny-all policy.
 */
export const STATUS_PAGE_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline' https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js https://cdn.jsdelivr.net/npm/chartjs-adapter-date-fns@3.0.0/dist/chartjs-adapter-date-fns.bundle.min.js",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

const isStatusPage = (path: string) =>
  path === "/api/status" || path === "/api/status/";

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
  const policy = isStatusPage(c.req.path)
    ? STATUS_PAGE_POLICY
    : API_CONTENT_SECURITY_POLICY;
  // Responses such as `Response.redirect()` have immutable headers.
  if (!trySetHeaders(c.res.headers, policy)) {
    c.res = new Response(c.res.body, c.res);
    trySetHeaders(c.res.headers, policy);
  }
});
