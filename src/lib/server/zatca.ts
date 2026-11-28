/**
 * ZATCA e-invoicing groundwork (ISSUE-028, D44).
 *
 * Phase scope is DEFERRED to the pending legal/tax review — this module ships
 * ONLY the artifacts valid under BOTH phases:
 *  - the simplified-tax-invoice QR **TLV encoder/decoder** (ZATCA spec: 5
 *    fixed tags, UTF-8 values, single-byte tag + single-byte length, payload
 *    base64 for the QR image)
 *  - the documented **invoice field map** (where each QR value comes from
 *    once the phase lands — no VAT math lives here, ISSUE-028 keeps the VAT
 *    computation engine out of scope)
 *  - a **fail-closed Fatoora client stub** behind the ZATCA_* env slots — no
 *    live call is possible without credentials that do not exist here.
 *
 * Deliberately NOT shipped (Phase-1-only, phase undecided): Prisma schema
 * fields on the invoice data model, XML (UBL) serialization, and any UI
 * invoice flow. The billing UI keeps its honest "in setup — receipts are
 * display only" notice until a reviewed spec lands.
 *
 * Verification: offline ZATCA sample validators are unavailable in this
 * environment — the encoder is proven by structural round-trip tests
 * (tests/unit/zatca.test.ts); the validator run is on the recorded blocked
 * list in the issue's execution record.
 */

import {
  ZATCA_BASE_URL,
  ZATCA_CLIENT_ID,
  ZATCA_CLIENT_SECRET,
  ZATCA_MODE,
  ZATCA_SELLER_NAME,
  ZATCA_SELLER_VAT,
} from "@/lib/server/config";

// ── QR TLV (simplified tax invoice) ─────────────────────────────────────────

/** The five QR values of a ZATCA simplified tax invoice (current spec rev). */
export interface ZatcaQrFields {
  /** Merchant legal name (Arabic or Latin — UTF-8 handles both). */
  sellerName: string;
  /** 15-digit KSA VAT registration number (digits only). */
  vatNumber: string;
  /** Invoice issue time, ISO-8601. */
  timestamp: string;
  /** Invoice total INCLUDING VAT, SAR, 2-decimal precision. */
  totalWithVat: number;
  /** VAT share of the total, SAR, 2-decimal precision. */
  vatAmount: number;
}

/** Typed QR construction failure (invalid field — caller-facing message). */
export class ZatcaQrError extends Error {
  constructor(message: string) {
    super(`[zatca] ${message}`);
    this.name = "ZatcaQrError";
  }
}

/** Typed Fatoora integration failure (not configured / not shipped). */
export class ZatcaIntegrationError extends Error {
  constructor(message: string) {
    super(`[zatca] ${message}`);
    this.name = "ZatcaIntegrationError";
  }
}

/** Tag order is fixed by the spec — never reorder, never extend speculatively. */
const QR_TAGS = {
  sellerName: 1,
  vatNumber: 2,
  timestamp: 3,
  totalWithVat: 4,
  vatAmount: 5,
} as const;

/** Single-byte length prefix ⇒ each value is capped at 255 UTF-8 bytes. */
const TLV_MAX_BYTES = 255;
/** KSA VAT registration numbers are exactly 15 digits. */
const VAT_NUMBER_RE = /^[0-9]{15}$/;
/** Amount ceiling keeps toFixed(2) well inside the TLV length cap. */
const AMOUNT_MAX = 9_999_999.99;

function assertField(name: keyof ZatcaQrFields, value: string): void {
  const bytes = new TextEncoder().encode(value).length;
  if (bytes === 0) throw new ZatcaQrError(`${name} must not be empty`);
  if (bytes > TLV_MAX_BYTES) {
    throw new ZatcaQrError(`${name} exceeds the TLV ${TLV_MAX_BYTES}-byte value cap (${bytes} bytes)`);
  }
}

function assertAmount(name: "totalWithVat" | "vatAmount", value: number): void {
  if (!Number.isFinite(value) || value < 0) throw new ZatcaQrError(`${name} must be a finite non-negative number`);
  if (value > AMOUNT_MAX) throw new ZatcaQrError(`${name} exceeds the supported ceiling (${AMOUNT_MAX})`);
}

/**
 * Validate + normalize QR input. Throws ZatcaQrError on any invalid field —
 * a malformed QR must never be generated (it would be a non-compliant
 * invoice artifact).
 */
export function validateQrFields(fields: ZatcaQrFields): ZatcaQrFields {
  const sellerName = fields.sellerName.trim();
  assertField("sellerName", sellerName);

  const vatNumber = fields.vatNumber.trim();
  if (!VAT_NUMBER_RE.test(vatNumber)) throw new ZatcaQrError("vatNumber must be exactly 15 digits (KSA VAT registration)");
  assertField("vatNumber", vatNumber);

  const timestamp = fields.timestamp.trim();
  if (!timestamp || Number.isNaN(Date.parse(timestamp))) {
    throw new ZatcaQrError("timestamp must be an ISO-8601 date-time");
  }
  assertField("timestamp", timestamp);

  assertAmount("totalWithVat", fields.totalWithVat);
  assertAmount("vatAmount", fields.vatAmount);

  return {
    sellerName,
    vatNumber,
    timestamp,
    totalWithVat: Number(fields.totalWithVat.toFixed(2)),
    vatAmount: Number(fields.vatAmount.toFixed(2)),
  };
}

function tlv(tag: number, value: string): Uint8Array {
  const bytes = new TextEncoder().encode(value);
  // validateQrFields already enforced the cap — this is the encode-time
  // backstop for direct callers of the low-level helper.
  if (bytes.length > TLV_MAX_BYTES) throw new ZatcaQrError(`tag ${tag} value exceeds ${TLV_MAX_BYTES} bytes`);
  return Uint8Array.from([tag, bytes.length, ...bytes]);
}

/**
 * Encode the 5-tag TLV payload (the raw QR bytes before base64).
 * Values: tag1 seller · tag2 VAT no · tag3 timestamp · tag4 total w/ VAT
 * (2 decimals) · tag5 VAT amount (2 decimals).
 */
export function encodeTlv(fields: ZatcaQrFields): Uint8Array {
  const v = validateQrFields(fields);
  const parts = [
    tlv(QR_TAGS.sellerName, v.sellerName),
    tlv(QR_TAGS.vatNumber, v.vatNumber),
    tlv(QR_TAGS.timestamp, v.timestamp),
    tlv(QR_TAGS.totalWithVat, v.totalWithVat.toFixed(2)),
    tlv(QR_TAGS.vatAmount, v.vatAmount.toFixed(2)),
  ];
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/** The QR payload as base64 — the string a QR image generator consumes. */
export function zatcaQrBase64(fields: ZatcaQrFields): string {
  return Buffer.from(encodeTlv(fields)).toString("base64");
}

export interface ZatcaTlvPair {
  tag: number;
  value: string;
}

/** Decode raw TLV bytes back to tag/value pairs (spec-ordered as encoded). */
export function decodeTlv(payload: Uint8Array): ZatcaTlvPair[] {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const pairs: ZatcaTlvPair[] = [];
  let i = 0;
  while (i < payload.length) {
    if (i + 2 > payload.length) throw new ZatcaQrError("truncated TLV payload (dangling tag/length byte)");
    const tag = payload[i];
    const len = payload[i + 1];
    if (i + 2 + len > payload.length) throw new ZatcaQrError("truncated TLV payload (value shorter than declared length)");
    pairs.push({ tag, value: decoder.decode(payload.subarray(i + 2, i + 2 + len)) });
    i += 2 + len;
  }
  return pairs;
}

/** Decode a base64 QR payload (inverse of zatcaQrBase64). */
export function decodeTlvBase64(base64: string): ZatcaTlvPair[] {
  return decodeTlv(new Uint8Array(Buffer.from(base64, "base64")));
}

// ── Invoice field map (both phases) ──────────────────────────────────────────

/**
 * Documented source of truth for each QR value once the phase lands (D44).
 * This is a MAP, not a computation — the VAT engine stays out of scope
 * (ISSUE-028) and no value is invented here.
 */
export const ZATCA_QR_FIELD_MAP = {
  sellerName: { tag: QR_TAGS.sellerName, source: "env ZATCA_SELLER_NAME — merchant legal name" },
  vatNumber: { tag: QR_TAGS.vatNumber, source: "env ZATCA_SELLER_VAT — 15-digit KSA VAT registration" },
  timestamp: {
    tag: QR_TAGS.timestamp,
    source: "invoice issue time (ISO-8601) — payment-event createdMs when issued from a webhook, local clock for Phase-1 invoices",
  },
  totalWithVat: { tag: QR_TAGS.totalWithVat, source: "plan price incl. VAT (src/lib/plans.ts, SAR)" },
  vatAmount: {
    tag: QR_TAGS.vatAmount,
    source: "VAT share of the plan price — computed by the (future, out-of-scope) VAT engine, never inside this module",
  },
} as const;

/**
 * Build QR fields from invoice amounts + the deployment's seller identity
 * (ZATCA_SELLER_NAME / ZATCA_SELLER_VAT). The wiring point for whichever
 * phase lands — throws ZatcaQrError when the identity env is unset/invalid
 * or the amounts are malformed.
 */
export function buildQrFields(input: {
  timestamp: string | number;
  totalWithVat: number;
  vatAmount: number;
}): ZatcaQrFields {
  return validateQrFields({
    sellerName: ZATCA_SELLER_NAME,
    vatNumber: ZATCA_SELLER_VAT,
    timestamp: typeof input.timestamp === "number" ? new Date(input.timestamp).toISOString() : input.timestamp,
    totalWithVat: input.totalWithVat,
    vatAmount: input.vatAmount,
  });
}

// ── Fatoora client stub (fail-closed) ────────────────────────────────────────

export interface ZatcaClientConfig {
  mode: "sandbox" | "production";
  baseUrl: string;
  clientId: string;
  clientSecret: string;
}

/**
 * Fatoora integration stub. Methods throw ZatcaIntegrationError — the live
 * protocol (compliance CSID / production CSID, signed XML, invoice reporting
 * + clearance) ships only after the phase decision (D44). Constructing the
 * client requires the full credential set, so an unconfigured deployment can
 * never reach even the stub paths.
 */
export class ZatcaClient {
  constructor(readonly config: ZatcaClientConfig) {
    if (!config.baseUrl || !config.clientId || !config.clientSecret) {
      throw new ZatcaIntegrationError("Fatoora client requires baseUrl, clientId and clientSecret");
    }
  }

  /** Report a simplified invoice — NOT SHIPPED (phase pending, D44). */
  async reportInvoice(_xml: string): Promise<never> {
    throw new ZatcaIntegrationError(`reportInvoice not implemented — phase decision pending (D44, mode ${this.config.mode})`);
  }

  /** Clear a standard (B2B) invoice — NOT SHIPPED (phase pending, D44). */
  async clearInvoice(_xml: string): Promise<never> {
    throw new ZatcaIntegrationError(`clearInvoice not implemented — phase decision pending (D44, mode ${this.config.mode})`);
  }
}

/** Full credential set present? (ZATCA_MODE=sandbox|production + all slots.) */
export function isZatcaConfigured(): boolean {
  return Boolean(
    (ZATCA_MODE === "sandbox" || ZATCA_MODE === "production") &&
      ZATCA_BASE_URL &&
      ZATCA_CLIENT_ID &&
      ZATCA_CLIENT_SECRET,
  );
}

/**
 * Client factory — null when unconfigured (fail-closed: callers treat null
 * as "integration off", exactly like the payments adapter registry).
 */
export function getZatcaClient(): ZatcaClient | null {
  if (!isZatcaConfigured()) return null;
  return new ZatcaClient({
    mode: ZATCA_MODE as "sandbox" | "production",
    baseUrl: ZATCA_BASE_URL,
    clientId: ZATCA_CLIENT_ID,
    clientSecret: ZATCA_CLIENT_SECRET,
  });
}
