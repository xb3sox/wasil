import * as z from "zod";

import {
  selectCustomerSchema,
  selectOrderSchema,
  selectSubscriptionSchema,
} from "@workspace/db/schema";

export const getBillingSummaryResponseSchema = z.array(
  selectCustomerSchema.extend({
    subscriptions: z.array(selectSubscriptionSchema),
    orders: z.array(selectOrderSchema),
  }),
);

export const getTaxInvoicesResponseSchema = z.array(
  z.object({
    id: z.string(),
    invoiceNumber: z.string(),
    issuedAt: z.string(),
    total: z.number().int(),
    currency: z.string(),
  }),
);

export type TaxInvoiceListItem = z.infer<
  typeof getTaxInvoicesResponseSchema
>[number];

export const getTaxInvoiceResponseSchema = z.object({
  invoice: z.object({
    id: z.string(),
    referenceId: z.string(),
    invoiceNumber: z.string(),
    sequenceNumber: z.number().int(),
    invoiceType: z.string(),
    status: z.string(),
    seller: z.object({
      legalNameAr: z.string(),
      legalNameEn: z.string().nullable(),
      vatNumber: z.string(),
      crNumber: z.string().nullable(),
      addressLines: z.array(z.string()),
    }),
    buyerName: z.string(),
    buyerVatNumber: z.string().nullable(),
    buyerAddress: z.string().nullable(),
    issuedAt: z.string(),
    suppliedAt: z.string(),
    currency: z.string(),
    subtotal: z.number().int(),
    vatAmount: z.number().int(),
    total: z.number().int(),
    vatRateBasisPoints: z.number().int(),
    qrBase64: z.string(),
  }),
  lines: z.array(
    z.object({
      id: z.string(),
      lineNumber: z.number().int(),
      descriptionAr: z.string(),
      descriptionEn: z.string().nullable(),
      quantity: z.number().int(),
      unitPrice: z.number().int(),
      lineNet: z.number().int(),
      vatAmount: z.number().int(),
      lineTotal: z.number().int(),
      vatRateBasisPoints: z.number().int(),
    }),
  ),
});

export type TaxInvoiceDetailResponse = z.infer<
  typeof getTaxInvoiceResponseSchema
>;
