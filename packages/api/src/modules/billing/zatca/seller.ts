import { defineEnv } from "envin";
import * as z from "zod";

import { envConfig } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";

import { VAT_NUMBER_RE } from "./tlv";

import type { TaxInvoiceSellerSnapshot } from "@workspace/db/schema";
import type { Preset } from "envin/types";

/**
 * The platform is the seller on every tax invoice. Its identity comes from
 * these variables (all optional, so a deployment without them still starts
 * and takes payments). Invoicing stays OFF until the required ones are set
 * and valid; nothing is generated while it is off.
 */
export const preset = {
  id: "zatca",
  server: {
    // Required to enable invoicing:
    ZATCA_SELLER_NAME_AR: z.string().optional(),
    ZATCA_SELLER_VAT_NUMBER: z.string().optional(),
    ZATCA_SELLER_ADDRESS_LINE_1: z.string().optional(),
    ZATCA_SELLER_CITY: z.string().optional(),
    ZATCA_SELLER_POSTAL_CODE: z.string().optional(),
    // Optional:
    ZATCA_SELLER_NAME_EN: z.string().optional(),
    ZATCA_SELLER_CR_NUMBER: z.string().optional(),
    ZATCA_SELLER_ADDRESS_LINE_2: z.string().optional(),
    ZATCA_INVOICE_PREFIX: z.string().optional(),
  },
} as const satisfies Preset;

export type SellerEnv = Partial<
  Record<keyof (typeof preset)["server"], string | undefined>
>;

export interface SellerProfile extends TaxInvoiceSellerSnapshot {
  invoicePrefix: string;
}

export type SellerProfileStatus =
  | { enabled: true; profile: SellerProfile }
  | {
      enabled: false;
      /** Env names that are missing or invalid (never their values). */
      problems: string[];
    };

// Arabic letters only (U+0621-063A, 0641-064A, 066E-066F, 0671-06D3): not
// digits, punctuation, tatweel (U+0640) or vowel marks (U+064B-065F, 0670).
const ARABIC_LETTER = /[ء-غف-يٮٯٱ-ۓ]/;
const QR_VALUE_MAX_BYTES = 255;
const POSTAL_CODE = /^[0-9]{5}$/;
const CR_NUMBER = /^[0-9]{10}$/;
const PREFIX = /^[A-Z0-9-]{1,12}$/;
export const DEFAULT_INVOICE_PREFIX = "INV";

const clean = (value: string | undefined) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/**
 * Pure check of the seller env. Arabic legal name (must contain Arabic
 * letters: Arabic is mandatory on the invoice; at most 255 UTF-8 bytes, the
 * QR value cap), 15-digit VAT number, and a national address (line 1 and
 * city with Arabic letters, 5-digit postal code) are required; the
 * English name, CR number (10 digits), address line 2 and invoice prefix
 * are optional.
 */
export const sellerProfileFrom = (raw: SellerEnv): SellerProfileStatus => {
  const problems: string[] = [];
  const nameAr = clean(raw.ZATCA_SELLER_NAME_AR);
  const vat = clean(raw.ZATCA_SELLER_VAT_NUMBER);
  const line1 = clean(raw.ZATCA_SELLER_ADDRESS_LINE_1);
  const line2 = clean(raw.ZATCA_SELLER_ADDRESS_LINE_2);
  const city = clean(raw.ZATCA_SELLER_CITY);
  const postal = clean(raw.ZATCA_SELLER_POSTAL_CODE);
  const cr = clean(raw.ZATCA_SELLER_CR_NUMBER);
  const prefix = clean(raw.ZATCA_INVOICE_PREFIX)?.toUpperCase() ?? null;

  // The Arabic name is QR tag 1: a TLV value holds at most 255 UTF-8 bytes.
  // Checked here so an over-long name turns invoicing off instead of
  // failing every payment settlement.
  if (
    !nameAr ||
    !ARABIC_LETTER.test(nameAr) ||
    new TextEncoder().encode(nameAr).length > QR_VALUE_MAX_BYTES
  ) {
    problems.push("ZATCA_SELLER_NAME_AR");
  }
  if (!vat || !VAT_NUMBER_RE.test(vat))
    problems.push("ZATCA_SELLER_VAT_NUMBER");
  // Visible invoice fields must be in Arabic: the address too.
  if (!line1 || !ARABIC_LETTER.test(line1)) {
    problems.push("ZATCA_SELLER_ADDRESS_LINE_1");
  }
  if (!city || !ARABIC_LETTER.test(city)) problems.push("ZATCA_SELLER_CITY");
  if (!postal || !POSTAL_CODE.test(postal)) {
    problems.push("ZATCA_SELLER_POSTAL_CODE");
  }
  if (cr && !CR_NUMBER.test(cr)) problems.push("ZATCA_SELLER_CR_NUMBER");
  if (prefix && !PREFIX.test(prefix)) problems.push("ZATCA_INVOICE_PREFIX");

  if (problems.length || !nameAr || !vat || !line1 || !city || !postal) {
    return { enabled: false, problems };
  }
  return {
    enabled: true,
    profile: {
      legalNameAr: nameAr,
      legalNameEn: clean(raw.ZATCA_SELLER_NAME_EN),
      vatNumber: vat,
      crNumber: cr,
      addressLines: [line1, ...(line2 ? [line2] : []), `${city} ${postal}`],
      invoicePrefix: prefix ?? DEFAULT_INVOICE_PREFIX,
    },
  };
};

let cached: SellerProfileStatus | null = null;

/** The deployment's seller profile, read once from the environment. */
export const getSellerProfile = (): SellerProfileStatus => {
  if (cached) return cached;
  cached = sellerProfileFrom(
    defineEnv({ ...envConfig, ...preset, env: process.env }),
  );
  if (!cached.enabled) {
    logger.warn(
      `[zatca] tax invoicing is OFF: seller profile incomplete (${cached.problems.join(", ") || "not configured"}); payments still work`,
    );
  }
  return cached;
};
