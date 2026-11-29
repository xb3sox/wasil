import { HttpStatusCode } from "@workspace/shared/constants";
import { logger } from "@workspace/shared/logger";
import { HttpException } from "@workspace/shared/utils";

import { env } from "./env";

/** https://docs.moyasar.com/api/api-introduction */
export const MOYASAR_API_URL = "https://api.moyasar.com/v1";
const TIMEOUT_MS = 10_000;

/** The fields we read; card details in `source` are never stored or logged. */
export interface MoyasarPayment {
  id: string;
  status: string;
  amount: number;
  currency: string;
  /** Amount already refunded, in minor units. */
  refunded?: number;
  invoice_id?: string | null;
  metadata?: Record<string, string> | null;
}

export interface MoyasarInvoice {
  id: string;
  status: string;
  amount: number;
  currency: string;
  url?: string;
  metadata?: Record<string, string> | null;
}

export interface CreateInvoiceInput {
  amount: number;
  currency: string;
  description: string;
  success_url: string;
  back_url: string;
  expired_at: string;
  metadata: Record<string, string>;
}

/** Raised for a 404 so callers can tell "not ours" from a transient failure. */
export class MoyasarNotFoundError extends Error {}

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  // HTTP Basic: secret key as username, empty password.
  // https://docs.moyasar.com/api/authentication
  const auth = Buffer.from(`${env.MOYASAR_SECRET_KEY}:`).toString("base64");
  let res: Response;
  try {
    res = await fetch(`${MOYASAR_API_URL}${path}`, {
      ...init,
      headers: {
        authorization: `Basic ${auth}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    logger.error(`[moyasar] request failed: ${path}: ${String(error)}`);
    throw new HttpException(HttpStatusCode.BAD_GATEWAY, {
      code: "billing:error.checkout",
    });
  }

  if (res.status === 404) {
    throw new MoyasarNotFoundError(path);
  }
  if (!res.ok) {
    // Status only: error bodies can echo request fields.
    logger.error(`[moyasar] ${path} responded ${res.status}`);
    throw new HttpException(HttpStatusCode.BAD_GATEWAY, {
      code: "billing:error.checkout",
    });
  }
  return (await res.json()) as T;
};

/** https://docs.moyasar.com/api/invoices/01-create-invoice */
export const createInvoice = (input: CreateInvoiceInput) =>
  request<MoyasarInvoice>("/invoices", {
    method: "POST",
    body: JSON.stringify(input),
  });

/** https://docs.moyasar.com/api/invoices/04-show-invoice */
export const fetchInvoice = (id: string) =>
  request<MoyasarInvoice>(`/invoices/${encodeURIComponent(id)}`);

/** https://docs.moyasar.com/api/payments/02-fetch-payment */
export const fetchPayment = (id: string) =>
  request<MoyasarPayment>(`/payments/${encodeURIComponent(id)}`);
