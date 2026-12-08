/**
 * Inbound email webhook authentication (issue #459). The URL token only
 * says which inbox an email is for; workspace admins see it, so it proves
 * nothing about who posted. A delivery is accepted only when it carries
 * proof of the deployment secret (`EMAIL_INBOUND_SECRET`), which only the
 * operator's mail provider or relay holds:
 *
 * - a signature: `x-wasil-timestamp: <unix seconds>` and
 *   `x-wasil-signature: sha256=<hex HMAC-SHA256 of "<timestamp>.<raw body>">`,
 *   within 5 minutes of now (relays, e.g. an email worker);
 * - or HTTP Basic auth whose password is the secret (providers that only
 *   support credentials in the webhook URL, e.g. `https://inbound:<secret>@…`).
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const INBOUND_SIGNATURE_TOLERANCE_SECONDS = 300;

export interface InboundAuthInput {
  rawBody: Uint8Array;
  timestamp: string | undefined;
  signature: string | undefined;
  authorization: string | undefined;
  secret: string;
  nowMs?: number;
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** Constant-time string compare (lengths hidden by hashing first). */
function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b));
}

function hasValidSignature(input: InboundAuthInput): boolean {
  const { timestamp, signature, secret, rawBody } = input;
  if (!timestamp || !signature || !/^\d{1,12}$/.test(timestamp)) return false;
  const nowSeconds = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (
    Math.abs(nowSeconds - Number(timestamp)) >
    INBOUND_SIGNATURE_TOLERANCE_SECONDS
  ) {
    return false;
  }
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.`, "utf8")
    .update(rawBody)
    .digest("hex");
  return safeEqual(signature.trim().toLowerCase(), `sha256=${expected}`);
}

function hasValidBasicAuth(input: InboundAuthInput): boolean {
  const match = /^Basic\s+([A-Za-z0-9+/=]{1,1024})$/i.exec(
    input.authorization?.trim() ?? "",
  );
  if (!match?.[1]) return false;
  const decoded = Buffer.from(match[1], "base64").toString("utf8");
  const colon = decoded.indexOf(":");
  if (colon < 0) return false;
  return safeEqual(decoded.slice(colon + 1), input.secret);
}

/** True when the delivery proves it holds the deployment's inbound secret. */
export function isAuthenticInboundDelivery(input: InboundAuthInput): boolean {
  if (!input.secret) return false;
  return hasValidSignature(input) || hasValidBasicAuth(input);
}
