import { NextRequest } from "next/server";
import { ZodError, ZodType } from "zod";
import { API_ERROR_CODES } from "@/lib/types";

export function jsonOk<T>(data: T, init?: ResponseInit) {
  return Response.json(data as object, init);
}

export function jsonError(code: string, message: string, status: number, details?: unknown) {
  return Response.json({ code, message, details }, { status });
}

export class HttpError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number = 400,
    public details?: unknown,
  ) {
    super(message);
  }
}

export async function parseBody<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  // CSRF hardening: text/plain (or missing) content types are rejected so a
  // cross-site "simple request" can never reach the JSON parser.
  if (!req.headers.get("content-type")?.includes("application/json")) {
    throw new HttpError(API_ERROR_CODES.VALIDATION, "Unsupported Media Type", 415);
  }
  // Memory-DoS guard: reject oversized bodies BEFORE buffering them. The
  // largest legitimate payload is a 4 000-char playground message — 1 MB is a
  // generous ceiling that still blocks multi-GB unauthenticated uploads.
  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (contentLength > 1024 * 1024) {
    throw new HttpError(API_ERROR_CODES.VALIDATION, "Payload too large", 413);
  }
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(API_ERROR_CODES.VALIDATION, "Invalid JSON body", 400);
  }
  try {
    return schema.parse(raw);
  } catch (e) {
    if (e instanceof ZodError) {
      throw new HttpError(API_ERROR_CODES.VALIDATION, "Validation failed", 400, e.issues);
    }
    throw e;
  }
}

export function handleApiError(err: unknown) {
  if (err instanceof HttpError) {
    return jsonError(err.code, err.message, err.status, err.details);
  }
  console.error("[api] unhandled", err);
  return jsonError(API_ERROR_CODES.INTERNAL, "حدث خطأ داخلي — حاول مجددًا", 500);
}
