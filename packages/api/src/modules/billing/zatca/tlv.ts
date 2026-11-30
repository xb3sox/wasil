/**
 * QR payload of a simplified tax invoice (ZATCA phase 1 format), ported
 * unchanged in behaviour from the old app (`src/lib/server/zatca.ts`).
 *
 * Five fixed tags, each a one-byte tag, a one-byte length of the UTF-8 bytes
 * of the value, then those bytes; no separators; the QR code holds the Base64
 * of the whole byte array. Source: ZATCA "Guide to Developed FATOORA
 * Compliant QR Code" (18 Nov 2021),
 * https://zatca.gov.sa/en/E-Invoicing/SystemsDevelopers/Documents/QRCodeCreation.pdf
 *
 * This produces the format only. Whether an invoice meets ZATCA's rules is
 * for an accountant / ZATCA review to confirm before real use.
 */

/** The five QR values of a simplified tax invoice. */
export interface ZatcaQrFields {
  /** Seller legal name (Arabic or Latin: UTF-8 handles both). */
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

/** Typed QR construction failure (invalid field). */
export class ZatcaQrError extends Error {
  constructor(message: string) {
    super(`[zatca] ${message}`);
    this.name = "ZatcaQrError";
  }
}

/** Tag order is fixed by the spec: never reorder, never extend speculatively. */
const QR_TAGS = {
  sellerName: 1,
  vatNumber: 2,
  timestamp: 3,
  totalWithVat: 4,
  vatAmount: 5,
} as const;

/** Single-byte length prefix: each value is capped at 255 UTF-8 bytes. */
const TLV_MAX_BYTES = 255;
/** KSA VAT registration numbers are exactly 15 digits. */
export const VAT_NUMBER_RE = /^[0-9]{15}$/;
/** Amount ceiling keeps toFixed(2) well inside the TLV length cap. */
const AMOUNT_MAX = 9_999_999.99;

const assertField = (name: keyof ZatcaQrFields, value: string) => {
  const bytes = new TextEncoder().encode(value).length;
  if (bytes === 0) throw new ZatcaQrError(`${name} must not be empty`);
  if (bytes > TLV_MAX_BYTES) {
    throw new ZatcaQrError(
      `${name} exceeds the TLV ${TLV_MAX_BYTES}-byte value cap (${bytes} bytes)`,
    );
  }
};

const assertAmount = (name: "totalWithVat" | "vatAmount", value: number) => {
  if (!Number.isFinite(value) || value < 0) {
    throw new ZatcaQrError(`${name} must be a finite non-negative number`);
  }
  if (value > AMOUNT_MAX) {
    throw new ZatcaQrError(
      `${name} exceeds the supported ceiling (${AMOUNT_MAX})`,
    );
  }
};

/**
 * Validates and normalizes QR input. Throws ZatcaQrError on any invalid
 * field: a malformed QR payload is never generated.
 */
export const validateQrFields = (fields: ZatcaQrFields): ZatcaQrFields => {
  const sellerName = fields.sellerName.trim();
  assertField("sellerName", sellerName);

  const vatNumber = fields.vatNumber.trim();
  if (!VAT_NUMBER_RE.test(vatNumber)) {
    throw new ZatcaQrError(
      "vatNumber must be exactly 15 digits (KSA VAT registration)",
    );
  }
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
};

const tlv = (tag: number, value: string) => {
  const bytes = new TextEncoder().encode(value);
  // validateQrFields already enforced the cap; encode-time backstop.
  if (bytes.length > TLV_MAX_BYTES) {
    throw new ZatcaQrError(`tag ${tag} value exceeds ${TLV_MAX_BYTES} bytes`);
  }
  return Uint8Array.from([tag, bytes.length, ...bytes]);
};

/**
 * Encodes the 5-tag TLV payload (the raw QR bytes before Base64).
 * tag1 seller, tag2 VAT number, tag3 timestamp, tag4 total with VAT
 * (2 decimals), tag5 VAT amount (2 decimals).
 */
export const encodeTlv = (fields: ZatcaQrFields): Uint8Array => {
  const v = validateQrFields(fields);
  const parts = [
    tlv(QR_TAGS.sellerName, v.sellerName),
    tlv(QR_TAGS.vatNumber, v.vatNumber),
    tlv(QR_TAGS.timestamp, v.timestamp),
    tlv(QR_TAGS.totalWithVat, v.totalWithVat.toFixed(2)),
    tlv(QR_TAGS.vatAmount, v.vatAmount.toFixed(2)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
};

/** The QR payload as Base64: the string a QR image generator consumes. */
export const zatcaQrBase64 = (fields: ZatcaQrFields): string =>
  Buffer.from(encodeTlv(fields)).toString("base64");

export interface ZatcaTlvPair {
  tag: number;
  value: string;
}

/** Decodes raw TLV bytes back to tag/value pairs (in encoded order). */
export const decodeTlv = (payload: Uint8Array): ZatcaTlvPair[] => {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const pairs: ZatcaTlvPair[] = [];
  let i = 0;
  while (i < payload.length) {
    if (i + 2 > payload.length) {
      throw new ZatcaQrError(
        "truncated TLV payload (dangling tag/length byte)",
      );
    }
    const tag = payload[i]!;
    const len = payload[i + 1]!;
    if (i + 2 + len > payload.length) {
      throw new ZatcaQrError(
        "truncated TLV payload (value shorter than declared length)",
      );
    }
    pairs.push({
      tag,
      value: decoder.decode(payload.subarray(i + 2, i + 2 + len)),
    });
    i += 2 + len;
  }
  return pairs;
};

/** Decodes a Base64 QR payload (inverse of zatcaQrBase64). */
export const decodeTlvBase64 = (base64: string): ZatcaTlvPair[] =>
  decodeTlv(new Uint8Array(Buffer.from(base64, "base64")));

/** Where each QR value comes from in this codebase. */
export const ZATCA_QR_FIELD_MAP = {
  sellerName: {
    tag: QR_TAGS.sellerName,
    source: "seller profile: ZATCA_SELLER_NAME_AR (Arabic legal name)",
  },
  vatNumber: {
    tag: QR_TAGS.vatNumber,
    source: "seller profile: ZATCA_SELLER_VAT_NUMBER (15 digits)",
  },
  timestamp: {
    tag: QR_TAGS.timestamp,
    source: "tax_invoice.issued_at, UTC, YYYY-MM-DDTHH:mm:ssZ",
  },
  totalWithVat: {
    tag: QR_TAGS.totalWithVat,
    source: "tax_invoice.total: the confirmed payment amount (VAT-inclusive)",
  },
  vatAmount: {
    tag: QR_TAGS.vatAmount,
    source: "tax_invoice.vat_amount: splitVatInclusive(total) in vat.ts",
  },
} as const;

/**
 * Builds QR fields from the seller identity and invoice amounts. Throws
 * ZatcaQrError when the identity or amounts are missing or malformed, so an
 * unconfigured seller can never produce a QR payload.
 */
export const buildQrFields = (
  seller: { name: string; vatNumber: string },
  input: {
    timestamp: string | number;
    totalWithVat: number;
    vatAmount: number;
  },
): ZatcaQrFields =>
  validateQrFields({
    sellerName: seller.name,
    vatNumber: seller.vatNumber,
    timestamp:
      typeof input.timestamp === "number"
        ? new Date(input.timestamp).toISOString()
        : input.timestamp,
    totalWithVat: input.totalWithVat,
    vatAmount: input.vatAmount,
  });
