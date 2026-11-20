import "server-only";
import ZAI from "z-ai-web-dev-sdk";
import { AI_API_KEY, AI_BASE_URL, AI_CHAT_MODEL, AI_PROVIDER } from "./config";

/**
 * AI provider abstraction for chat completions.
 *
 * Two providers share one call surface (`chatCompleteStream`):
 *
 *  - "zai" (default, unset AI_PROVIDER): the sandbox ZAI SDK, invoked exactly
 *    like the legacy inline implementation in ai.ts — lazy `ZAI.create()`
 *    singleton, system prompt delivered as the FIRST `assistant` message (per
 *    SDK docs), `thinking: { type: "disabled" }`, streaming over raw byte
 *    chunks decoded client-side. Sandbox behavior stays byte-identical: the
 *    request payload, SSE parsing and delta pacing are preserved verbatim.
 *    Note: the shared `temperature`/`maxTokens` options are deliberately NOT
 *    forwarded to the zai SDK — the legacy sandbox payload carried neither.
 *
 *  - "openai": any OpenAI-compatible API — POST
 *    `${AI_BASE_URL || "https://api.openai.com/v1"}/chat/completions` with
 *    `"stream": true`, Bearer auth, model = `AI_CHAT_MODEL || "gpt-4o-mini"`.
 *    SSE lines are parsed the same way; `finish_reason` is mapped through.
 *
 * Production resilience (applies to both providers):
 *  - 60s establishment timeout per attempt: bounds the time to obtain a
 *    response (non-streaming) or an open stream (streaming) — mirroring the
 *    legacy `withTimeout` semantics so long, actively-streaming generations
 *    are not cut off mid-flight.
 *  - 60s idle watchdog while streaming: resets on every chunk (legacy
 *    `withIdleTimeout` parity) so a stalled connection aborts the attempt.
 *  - Up to 2 EXTRA retries on 429 / 5xx / network / timeout errors, backoff
 *    1s then 3s, honoring a `Retry-After` header when present (capped at 30s
 *    so a pathological server hint cannot pin a request handler for minutes).
 *  - Circuit breaker: after 5 consecutive failed provider ATTEMPTS the
 *    circuit opens for 60s — calls fail fast with AIProviderError"CIRCUIT_OPEN";
 *    after the cooldown exactly one probe request is admitted (half-open);
 *    a probe success closes the circuit, a probe failure re-opens it.
 *
 * Retries never replay content: once a single delta has been handed to
 * `onDelta`, a failing attempt is propagated immediately (the caller already
 * emitted that text downstream).
 */

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export type AIProviderErrorCode = "TIMEOUT" | "RATE_LIMIT" | "PROVIDER_DOWN" | "CIRCUIT_OPEN" | "CONFIG";

/** Typed provider failure — callers can switch on `code` to degrade gracefully. */
export class AIProviderError extends Error {
  readonly code: AIProviderErrorCode;
  /** HTTP status when the failure came from an HTTP response, if known. */
  readonly status?: number;
  /** Server-provided Retry-After hint in ms, if the provider sent one. */
  readonly retryAfterMs?: number;
  constructor(
    code: AIProviderErrorCode,
    message: string,
    opts: { status?: number; retryAfterMs?: number; cause?: unknown } = {},
  ) {
    super(message);
    this.name = "AIProviderError";
    this.code = code;
    if (opts.status !== undefined) this.status = opts.status;
    if (opts.retryAfterMs !== undefined) this.retryAfterMs = opts.retryAfterMs;
    if (opts.cause !== undefined) this.cause = opts.cause;
  }
}

export interface ChatCompleteOptions {
  messages: ChatMessage[];
  temperature: number;
  maxTokens?: number;
  /** Per-call model override (ISSUE-121: Agent.model). "auto"/empty → the
   *  global AI_CHAT_MODEL. Honored by OpenAI-compatible providers; the zai
   *  sandbox SDK serves its single platform model and ignores it. */
  model?: string;
  /** Cooperative cancellation; aborting surfaces as a TIMEOUT-class AIProviderError. */
  signal?: AbortSignal;
  /** Called once per streamed content delta, in arrival order. */
  onDelta?: (delta: string) => void;
}

export interface ChatCompleteResult {
  text: string;
  finishReason?: string;
}

// ────────────────────────────── Tunables ──────────────────────────────

const ATTEMPT_TIMEOUT_MS = 60_000; // establishment timeout per attempt (legacy parity)
const STREAM_IDLE_TIMEOUT_MS = 60_000; // max silence between stream chunks (legacy parity)
const EXTRA_RETRIES = 2; // extra attempts after the first → 3 total
const RETRY_BACKOFF_MS = [1_000, 3_000];
const RETRY_AFTER_CAP_MS = 30_000; // never sleep longer than this on Retry-After
const BREAKER_FAILURE_THRESHOLD = 5; // consecutive failed attempts → open
const BREAKER_OPEN_MS = 60_000; // open → half-open cooldown

// ─────────────────────── ZAI client singleton ─────────────────────────
// Lazy singleton — the ONLY SDK client in the app (the old ai.ts zai()
// accessor was removed in ISSUE-121; every completion goes through here).

let _zai: Awaited<ReturnType<typeof ZAI.create>> | null = null;
export async function getZaiClient() {
  if (!_zai) _zai = await ZAI.create();
  return _zai;
}

// ───────────────────────── Circuit breaker ────────────────────────────
// Process-local state (single sandbox process; per instance in a multi-node
// deploy). Tracks consecutive failed provider ATTEMPTS across all callers.

const breaker = {
  consecutiveFailures: 0,
  openedAtMs: null as number | null,
  probeInFlight: false,
};

/**
 * Gate for every chatCompleteStream call. Returns "probe" when this call is
 * the single half-open probe admitted after the cooldown; throws
 * AIProviderError("CIRCUIT_OPEN") while the circuit is open.
 */
function admitCall(): "closed" | "probe" {
  if (breaker.openedAtMs === null) return "closed";
  const elapsed = Date.now() - breaker.openedAtMs;
  if (elapsed >= BREAKER_OPEN_MS) {
    if (breaker.probeInFlight) {
      throw new AIProviderError("CIRCUIT_OPEN", "AI provider circuit is half-open: a probe request is already in flight.");
    }
    breaker.probeInFlight = true; // admit exactly one probe
    return "probe";
  }
  const remainingS = Math.ceil((BREAKER_OPEN_MS - elapsed) / 1000);
  throw new AIProviderError(
    "CIRCUIT_OPEN",
    `AI provider circuit breaker is open after ${BREAKER_FAILURE_THRESHOLD} consecutive failures; retry in ~${remainingS}s.`,
  );
}

function recordProviderSuccess(): void {
  breaker.consecutiveFailures = 0;
  breaker.openedAtMs = null;
  breaker.probeInFlight = false;
}

function recordProviderFailure(): void {
  if (breaker.openedAtMs !== null) {
    // A probe just failed → re-open with a fresh cooldown.
    breaker.openedAtMs = Date.now();
    breaker.probeInFlight = false;
    return;
  }
  breaker.consecutiveFailures += 1;
  if (breaker.consecutiveFailures >= BREAKER_FAILURE_THRESHOLD) {
    breaker.openedAtMs = Date.now();
  }
}

/** Release the half-open probe slot when the probe ended without a verdict. */
function releaseProbeSlot(admission: "closed" | "probe"): void {
  if (admission === "probe") breaker.probeInFlight = false;
}

// ─────────────────────── Error normalization ──────────────────────────

function normalizeProviderError(err: unknown): AIProviderError {
  if (err instanceof AIProviderError) return err;
  const candidate = err as { status?: unknown; statusCode?: unknown } | null;
  const status =
    typeof candidate?.status === "number"
      ? candidate.status
      : typeof candidate?.statusCode === "number"
        ? candidate.statusCode
        : undefined;
  const message = err instanceof Error ? err.message : String(err);
  if (status === 429) return new AIProviderError("RATE_LIMIT", message, { status: 429, cause: err });
  if (status !== undefined && status >= 500) return new AIProviderError("PROVIDER_DOWN", message, { status, cause: err });
  // Unknown SDK/transport failure — treat as provider outage (retriable).
  return new AIProviderError("PROVIDER_DOWN", message, { cause: err });
}

function parseRetryAfter(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const seconds = Number(headerValue.trim());
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, RETRY_AFTER_CAP_MS);
  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) return Math.max(0, Math.min(dateMs - Date.now(), RETRY_AFTER_CAP_MS));
  return undefined;
}

function retryDelayMs(err: AIProviderError, retryNumber: number): number {
  // retryNumber is 1-based: first retry defaults to 1s, second to 3s.
  const fallback = RETRY_BACKOFF_MS[Math.min(retryNumber - 1, RETRY_BACKOFF_MS.length - 1)];
  if (err.retryAfterMs !== undefined) return err.retryAfterMs; // honor server hint when present
  return fallback;
}

function sleepBeforeRetry(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new AIProviderError("TIMEOUT", "Request aborted by caller."));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new AIProviderError("TIMEOUT", "Request aborted by caller."));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Establishment timeout: bounds the wait for a response/stream (legacy withTimeout parity). */
function withEstablishmentTimeout<T>(p: Promise<T>, ms: number = ATTEMPT_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new AIProviderError("TIMEOUT", `AI provider did not respond within ${ms}ms.`)),
        ms,
      );
    }),
  ]).finally(() => clearTimeout(timer));
}

// ────────────────────── Shared SSE consumption ────────────────────────

/**
 * Consumes a provider stream of raw byte chunks and decodes OpenAI-style SSE
 * — lifted verbatim from the legacy ai.ts implementation (line buffering,
 * "data:" framing, [DONE] sentinel, trailing flush) so the zai provider's
 * parsing is byte-identical. Calls onDelta per content delta and accumulates
 * the full text. A 60s idle watchdog resets on every chunk; a caller abort
 * breaks the loop promptly.
 */
async function consumeSse(
  chunks: AsyncIterable<Uint8Array | number[]>,
  o: { signal?: AbortSignal; onDelta?: (delta: string) => void },
): Promise<ChatCompleteResult> {
  if (o.signal?.aborted) throw new AIProviderError("TIMEOUT", "Request aborted by caller.");

  // Rejection fires as soon as the caller aborts, racing each chunk read.
  const aborted = new Promise<never>((_, reject) => {
    if (!o.signal) return;
    o.signal.addEventListener(
      "abort",
      () => reject(new AIProviderError("TIMEOUT", "Request aborted by caller.")),
      { once: true },
    );
  });
  aborted.catch(() => {}); // never surface as an unhandled rejection

  const decoder = new TextDecoder();
  let buf = "";
  let full = "";
  let finishReason: string | undefined;

  const it = (chunks as AsyncIterable<Uint8Array | number[]>)[Symbol.asyncIterator]();
  try {
    for (;;) {
      let idleTimer: ReturnType<typeof setTimeout> | undefined;
      const watchdog = new Promise<never>((_, reject) => {
        idleTimer = setTimeout(
          () =>
            reject(
              new AIProviderError(
                "TIMEOUT",
                `AI provider stream stalled for more than ${STREAM_IDLE_TIMEOUT_MS}ms.`,
              ),
            ),
          STREAM_IDLE_TIMEOUT_MS,
        );
      });
      try {
        const { done, value } = await Promise.race([it.next(), aborted, watchdog]);
        if (done) break;
        // zai SDK may yield Uint8Array or plain number[] — normalize as before.
        const bytes =
          value instanceof Uint8Array
            ? value
            : new Uint8Array(Object.values(value as unknown as Record<string, number>));
        buf += decoder.decode(bytes, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? ""; // keep partial line for next chunk
        for (const line of lines) {
          const t = line.trim();
          if (!t.startsWith("data:")) continue;
          const payload = t.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const j = JSON.parse(payload);
            const d = j.choices?.[0]?.delta?.content;
            if (d) {
              full += d;
              o.onDelta?.(d);
            }
            const fr = j.choices?.[0]?.finish_reason;
            if (typeof fr === "string" && fr) finishReason = fr;
          } catch {
            /* skip malformed */
          }
        }
      } finally {
        clearTimeout(idleTimer);
      }
    }
    // flush trailing buffered line
    const t = buf.trim();
    if (t.startsWith("data:")) {
      const payload = t.slice(5).trim();
      if (payload && payload !== "[DONE]") {
        try {
          const j = JSON.parse(payload);
          const d = j.choices?.[0]?.delta?.content;
          if (d) {
            full += d;
            o.onDelta?.(d);
          }
          const fr = j.choices?.[0]?.finish_reason;
          if (typeof fr === "string" && fr) finishReason = fr;
        } catch {
          /* skip */
        }
      }
    }
    return { text: full, finishReason };
  } finally {
    // Abort, stall or early-return must tear the provider stream down —
    // otherwise the socket and the generation keep running orphaned.
    try {
      await it.return?.();
    } catch {
      /* provider stream already closed */
    }
  }
}

/** Adapts a fetch ReadableStream into the byte-chunk iterator consumeSse expects. */
async function* bodyChunks(body: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value) yield value;
    }
  } finally {
    // Release the underlying connection when consumption stops early.
    try {
      await reader.cancel();
    } catch {
      /* already closed */
    }
  }
}

// ────────────────────────── Provider attempts ─────────────────────────

async function zaiAttempt(o: ChatCompleteOptions): Promise<ChatCompleteResult> {
  const client = await getZaiClient();
  // SDK convention (legacy parity): the system prompt is delivered as the
  // first message with role "assistant" — map any "system" message over.
  const zaiMessages = o.messages.map((m) =>
    m.role === "system" ? { role: "assistant" as const, content: m.content } : m,
  );

  if (o.onDelta) {
    // Streaming — payload identical to the legacy call (messages, thinking, stream).
    const stream = await withEstablishmentTimeout(
      client.chat.completions.create({
        messages: zaiMessages,
        thinking: { type: "disabled" },
        stream: true,
      }),
    );
    return consumeSse(stream as unknown as AsyncIterable<Uint8Array | number[]>, o);
  }

  // Non-streaming — payload identical to the legacy call (messages, thinking).
  // temperature/maxTokens stay out of the zai payload for sandbox byte-parity.
  const completion = await withEstablishmentTimeout(
    client.chat.completions.create({
      messages: zaiMessages,
      thinking: { type: "disabled" },
    }),
  );
  const choice = completion?.choices?.[0];
  return {
    text: choice?.message?.content ?? "",
    finishReason: typeof choice?.finish_reason === "string" ? choice.finish_reason : undefined,
  };
}

async function openaiAttempt(o: ChatCompleteOptions): Promise<ChatCompleteResult> {
  const base = (AI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const url = `${base}/chat/completions`;
  const body: Record<string, unknown> = {
    model: o.model || AI_CHAT_MODEL || "gpt-4o-mini",
    messages: o.messages, // "system" role passes through unchanged for OpenAI-compatible APIs
    temperature: o.temperature,
    stream: true,
  };
  if (o.maxTokens !== undefined) body.max_tokens = o.maxTokens;

  const controller = new AbortController();
  const onCallerAbort = () => controller.abort();
  o.signal?.addEventListener("abort", onCallerAbort, { once: true });
  let timedOut = false;
  // Establishment timeout: bound the wait for response headers, then hand
  // streaming over to the idle watchdog (long live generations stay legal).
  const establishTimer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, ATTEMPT_TIMEOUT_MS);

  let completed = false;
  try {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${AI_API_KEY}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err) {
      if (timedOut) {
        throw new AIProviderError("TIMEOUT", `AI provider did not respond within ${ATTEMPT_TIMEOUT_MS}ms.`);
      }
      if (o.signal?.aborted) throw new AIProviderError("TIMEOUT", "Request aborted by caller.");
      throw new AIProviderError(
        "PROVIDER_DOWN",
        `Network error contacting AI provider: ${err instanceof Error ? err.message : String(err)}`,
        { cause: err },
      );
    }

    if (!res.ok) {
      const retryAfterMs = parseRetryAfter(res.headers.get("retry-after"));
      const detail = await res.text().then((t) => t.slice(0, 300)).catch(() => "");
      if (res.status === 429) {
        throw new AIProviderError("RATE_LIMIT", `AI provider rate limited the request (429). ${detail}`.trim(), {
          status: 429,
          retryAfterMs,
          cause: detail,
        });
      }
      if (res.status >= 500) {
        throw new AIProviderError("PROVIDER_DOWN", `AI provider error (${res.status}). ${detail}`.trim(), {
          status: res.status,
          retryAfterMs,
          cause: detail,
        });
      }
      // Other 4xx (401/403 bad key, 400/404 bad request or model) won't heal
      // on retry — surface as CONFIG so callers stop and alert instead.
      throw new AIProviderError("CONFIG", `AI provider rejected the request (${res.status}). ${detail}`.trim(), {
        status: res.status,
        cause: detail,
      });
    }
    if (!res.body) {
      throw new AIProviderError("PROVIDER_DOWN", "AI provider returned an empty response body.");
    }

    const result = await consumeSse(bodyChunks(res.body), o);
    completed = true;
    return result;
  } finally {
    clearTimeout(establishTimer);
    o.signal?.removeEventListener("abort", onCallerAbort);
    if (!completed) controller.abort(); // release the socket on any early exit
  }
}

async function runAttempt(o: ChatCompleteOptions): Promise<ChatCompleteResult> {
  return AI_PROVIDER === "openai" ? openaiAttempt(o) : zaiAttempt(o);
}

// ─────────────────────────── Public entry point ───────────────────────

/**
 * Single chat-completion entry point behind the provider layer. Streams
 * deltas through `onDelta` (when provided) AND resolves with the full text.
 *
 * Resilience: establishment timeout + idle watchdog per attempt, up to 2
 * extra retries (429 / 5xx / network / timeout, 1s→3s backoff, Retry-After
 * honored), and a 5-failure/60s circuit breaker with half-open probing.
 * Throws AIProviderError on every failure path — callers switch on `code`:
 * TIMEOUT / RATE_LIMIT / PROVIDER_DOWN / CIRCUIT_OPEN / CONFIG.
 */
export async function chatCompleteStream(opts: ChatCompleteOptions): Promise<ChatCompleteResult> {
  // Config problems are caller errors: fail before the breaker judges health.
  if (AI_PROVIDER === "openai" && !AI_API_KEY) {
    throw new AIProviderError("CONFIG", "AI_API_KEY is required when AI_PROVIDER=\"openai\".");
  }

  const admission = admitCall(); // throws CIRCUIT_OPEN while open (fail fast)
  // A half-open probe is a single trial — no retries for it.
  const maxExtraRetries = admission === "probe" ? 0 : EXTRA_RETRIES;
  let sawDelta = false;
  const onDelta = opts.onDelta
    ? (delta: string) => {
        sawDelta = true; // content already delivered downstream → never retry
        opts.onDelta?.(delta);
      }
    : undefined;

  for (let attempt = 0; ; attempt += 1) {
    try {
      const result = await runAttempt({ ...opts, onDelta });
      recordProviderSuccess();
      return result;
    } catch (err) {
      if (opts.signal?.aborted) {
        releaseProbeSlot(admission);
        throw new AIProviderError("TIMEOUT", "Request aborted by caller.", { cause: err });
      }
      const e = normalizeProviderError(err);
      const retriable = e.code === "RATE_LIMIT" || e.code === "PROVIDER_DOWN" || e.code === "TIMEOUT";
      if (retriable) {
        recordProviderFailure();
      } else {
        // CONFIG-class or unknown non-provider failure: no verdict on health.
        releaseProbeSlot(admission);
      }
      if (!retriable || sawDelta || attempt >= maxExtraRetries) throw e;
      await sleepBeforeRetry(retryDelayMs(e, attempt + 1), opts.signal);
    }
  }
}
