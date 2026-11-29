import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";

import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { MAX_RAW_UPLOAD_REQUEST_BYTES } from "../chat/attachments";

/** Default for authenticated JSON APIs (knowledge text sources allow 500k chars). */
export const DEFAULT_BODY_LIMIT_BYTES = 2 * 1024 * 1024;
/** Public widget routes: one chat turn (legacy clients may resend a transcript). */
export const WIDGET_BODY_LIMIT_BYTES = 512 * 1024;

// Only attachment uploads (widget and dashboard chat) get the larger cap.
const UPLOAD_PATH_PATTERN = /\/conversations\/[^/]+\/attachments\/?$/;

const throwBodyTooLarge = (maxSize: number): never => {
  throw new HttpException(HttpStatusCode.PAYLOAD_TOO_LARGE, {
    code: "request.body_too_large",
    message: `Request body exceeds the ${maxSize} byte limit`,
  });
};

const createLimiter = (maxSize: number) =>
  bodyLimit({ maxSize, onError: () => throwBodyTooLarge(maxSize) });

const defaultLimiter = createLimiter(DEFAULT_BODY_LIMIT_BYTES);
const widgetLimiter = createLimiter(WIDGET_BODY_LIMIT_BYTES);
const uploadLimiter = createLimiter(MAX_RAW_UPLOAD_REQUEST_BYTES);

/** Caps request bodies in bytes before any route parses them (413 otherwise). */
export const requestBodyLimit = createMiddleware((c, next) => {
  if (c.req.method === "POST" && UPLOAD_PATH_PATTERN.test(c.req.path)) {
    return uploadLimiter(c, next);
  }
  if (c.req.path.startsWith("/api/widget/")) {
    return widgetLimiter(c, next);
  }
  return defaultLimiter(c, next);
});
