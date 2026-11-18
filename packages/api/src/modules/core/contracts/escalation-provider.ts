import * as z from "zod";

import { workspaceIdSchema } from "./errors";

export const escalationCustomerSchema = z.object({
  visitorId: z.string().min(1),
  email: z.string().email().optional(),
  name: z.string().optional(),
});

export const escalationHandoffInputSchema = z.object({
  workspaceId: workspaceIdSchema,
  conversationId: z.string().min(1),
  customer: escalationCustomerSchema,
  recentMessages: z.array(
    z.object({
      role: z.string().min(1),
      content: z.string(),
      timestamp: z.date(),
    }),
  ),
  reason: z.enum(["user_request", "frustration_detected", "unsupported_query"]),
});

export const escalationHandoffOutputSchema = z.object({
  externalConversationId: z.string().min(1),
  inboxId: z.string().min(1),
  status: z.enum(["assigned", "queued"]),
});

export type EscalationCustomer = z.infer<typeof escalationCustomerSchema>;
export type EscalationHandoffInput = z.infer<
  typeof escalationHandoffInputSchema
>;
export type EscalationHandoffOutput = z.infer<
  typeof escalationHandoffOutputSchema
>;

export interface IEscalationProvider {
  createHandoff(
    input: EscalationHandoffInput,
  ): Promise<EscalationHandoffOutput>;
  sendMessage(
    workspaceId: string,
    externalConversationId: string,
    message: string,
  ): Promise<void>;
  verifyWebhookSignature(
    signature: string,
    payload: string,
    timestampHeader?: string,
  ): boolean;
}
