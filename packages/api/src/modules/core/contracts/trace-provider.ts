import * as z from "zod";

import { workspaceIdSchema } from "./errors";

export const traceSpanInputSchema = z.object({
  workspaceId: workspaceIdSchema,
  traceId: z.string().min(1),
  spanName: z.string().min(1),
  agentId: z.string().min(1),
  input: z.record(z.string(), z.unknown()),
  output: z.record(z.string(), z.unknown()).optional(),
  model: z.string().optional(),
  tokenCount: z
    .object({
      prompt: z.number().int().nonnegative(),
      completion: z.number().int().nonnegative(),
    })
    .optional(),
  durationMs: z.number().nonnegative(),
  errorMessage: z.string().optional(),
});

export type TraceSpanInput = z.infer<typeof traceSpanInputSchema>;

export interface ITraceProvider {
  recordSpan(span: TraceSpanInput): Promise<void>;
  recordFeedback(
    workspaceId: string,
    traceId: string,
    score: number,
    comment?: string,
  ): Promise<void>;
}
