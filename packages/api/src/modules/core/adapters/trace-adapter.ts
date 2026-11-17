import { logger } from "@workspace/shared/logger";

import { assertWorkspaceId, traceSpanInputSchema } from "../contracts";

import type { ITraceProvider, TraceSpanInput } from "../contracts";

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g;
const CARD_RE = /\b(?:\d[ -]*?){13,19}\b/g;
const SECRET_RE = /\b(?:sk-[a-zA-Z0-9_-]{12,}|Bearer\s+[a-zA-Z0-9._-]+)\b/gi;

export function scrubPii(text: string): string {
  return text
    .replace(SECRET_RE, "[REDACTED_TOKEN]")
    .replace(EMAIL_RE, "[REDACTED_EMAIL]")
    .replace(CARD_RE, "[REDACTED_CARD]")
    .replace(PHONE_RE, "[REDACTED_PHONE]");
}

export function scrubRecord(
  obj: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === "string") {
      result[key] = scrubPii(value);
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      result[key] = scrubRecord(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }
  return result;
}

export class ConsoleTraceAdapter implements ITraceProvider {
  async recordSpan(span: TraceSpanInput): Promise<void> {
    const parsed = traceSpanInputSchema.parse(span);
    assertWorkspaceId(parsed.workspaceId);

    const scrubbed = {
      ...parsed,
      input: scrubRecord(parsed.input),
      output: parsed.output ? scrubRecord(parsed.output) : undefined,
      errorMessage: parsed.errorMessage
        ? scrubPii(parsed.errorMessage)
        : undefined,
    };

    logger.info(
      {
        otel: true,
        "gen_ai.request.model": scrubbed.model,
        "gen_ai.usage.input_tokens": scrubbed.tokenCount?.prompt,
        "gen_ai.usage.output_tokens": scrubbed.tokenCount?.completion,
        "db.system": "pgvector",
        spanName: scrubbed.spanName,
        traceId: scrubbed.traceId,
        workspaceId: scrubbed.workspaceId,
        agentId: scrubbed.agentId,
        durationMs: scrubbed.durationMs,
        input: scrubbed.input,
        output: scrubbed.output,
        errorMessage: scrubbed.errorMessage,
      },
      `OTEL span ${scrubbed.spanName}`,
    );
  }

  async recordFeedback(
    workspaceId: string,
    traceId: string,
    score: number,
    comment?: string,
  ): Promise<void> {
    assertWorkspaceId(workspaceId);
    logger.info(
      {
        otel: true,
        workspaceId,
        traceId,
        score,
        comment: comment ? scrubPii(comment) : undefined,
      },
      "OTEL feedback recorded",
    );
  }
}
