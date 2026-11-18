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
  onFinish?: (metrics: {
    text: string;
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
