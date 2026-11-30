import * as z from "zod";

import { workspaceIdSchema } from "./errors";

export const modelMessageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string(),
});

export const streamGenerationInputSchema = z.object({
  workspaceId: workspaceIdSchema,
  agentId: z.string().min(1),
  model: z.string().min(1),
  temperature: z.number().min(0).max(2),
  maxTokens: z.number().int().positive(),
  messages: z.array(modelMessageSchema).min(1),
  systemInstructions: z.string(),
});

export type ModelMessage = z.infer<typeof modelMessageSchema>;
export type StreamGenerationInputBase = z.infer<
  typeof streamGenerationInputSchema
>;

export interface GenerationMetrics {
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
}

export interface StreamGenerationInput extends StreamGenerationInputBase {
  abortSignal?: AbortSignal;
  /**
   * Chat turns: given the raw model text at the end of the generation's
   * step, returns the text to show instead when nothing readable was left after directives
   * are stripped (null keeps the reply as is). Whatever is streamed is
   * reported back as `visibleText`, which the caller stores.
   */
  resolveBlankReply?: (rawModelText: string) => string | null;
  onFinish?: (metrics: {
    /** Raw model text (directives included) for directive parsing. */
    text: string;
    /** Exactly what the visitor was streamed (directives removed). */
    visibleText?: string;
    promptTokens: number;
    completionTokens: number;
    durationMs: number;
    ttftMs: number;
  }) => Promise<void>;
}

export interface StreamGenerationOutput {
  toUIMessageStreamResponse: () => Response;
  textStream: AsyncIterable<string>;
  getMetrics: () => Promise<GenerationMetrics>;
}

export interface IModelGateway {
  streamText(input: StreamGenerationInput): Promise<StreamGenerationOutput>;
  calculateCost(
    model: string,
    promptTokens: number,
    completionTokens: number,
  ): number;
}
