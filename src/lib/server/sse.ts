import "server-only";
import type { StreamEvent } from "./ai";
import { logError } from "./logger";

/**
 * Bridges an async generator into an SSE ReadableStream.
 * Client disconnects (tab close) make `controller.enqueue` throw — every write
 * is guarded so the stream never crashes mid-turn. The generator is still
 * drained to completion: the AI reply and the billable usage row must be
 * persisted even when the visitor disappears mid-stream.
 */
export function sseStream(gen: AsyncGenerator<StreamEvent>): ReadableStream {
  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (payload: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(payload));
        } catch {
          closed = true; // client disconnected — keep draining silently
        }
      };
      try {
        for await (const ev of gen) {
          send(`data: ${JSON.stringify(ev)}\n\n`);
        }
      } catch (e) {
        logError("[sse] stream error", { err: e });
        send(`data: ${JSON.stringify({ type: "error", code: "INTERNAL", message: "خطأ داخلي" })}\n\n`);
      }
      send("data: [DONE]\n\n");
      if (!closed) {
        try {
          controller.close();
        } catch {
          /* already closed by the consumer */
        }
      }
    },
  });
}
