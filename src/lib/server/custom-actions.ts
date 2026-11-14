import "server-only";
import { assertSafeWebhookUrl, guardedPublicFetch } from "./fetch-guard";
import type { AgentActions } from "@/lib/types";

// ── Custom AI Actions (org-configured webhook integrations) ─────────────────
// Agent.actions JSON may carry `customActions`. When the visitor's latest
// message matches an action's trigger keyword, the engine calls the configured
// HTTP endpoint and injects the result into THIS turn's LLM context only.
// Hard guarantees: at most 2 actions per message (config order), 6 s timeout
// per call, results truncated to 1500 chars, request headers/body NEVER appear
// in the prompt (secret hygiene), and every failure mode degrades to a
// "failed: …" note — the chat can never 500 because of an action.

export interface CustomAction {
  id: string;
  name: string;
  description: string;
  method: "GET" | "POST";
  /** May contain a "{query}" placeholder — replaced with the URL-encoded user message. */
  url: string;
  /** ≤5 entries; used for the outbound fetch only, never echoed into the prompt. */
  headers?: Record<string, string>;
  /** POST only, ≤1000 chars. */
  body?: string;
  /** 1–10 keywords; ANY case-insensitive match in the user message triggers. */
  triggerKeywords: string[];
}

const ACTION_LIMITS = {
  maxExecutedPerMessage: 2,
  maxKeywords: 10,
  maxHeaders: 5,
  maxBodyChars: 1000,
  resultMaxChars: 1500,
  timeoutMs: 6_000,
} as const;

/** Defensive shape check — the blob is org-authored JSON, untrusted at runtime. */
function parseCustomActions(actions: AgentActions | undefined): CustomAction[] {
  const raw = (actions as { customActions?: unknown } | undefined)?.customActions;
  if (!Array.isArray(raw)) return [];
  const out: CustomAction[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const a = item as Partial<CustomAction>;
    if (typeof a.url !== "string" || !a.url.trim()) continue;
    const keywords = Array.isArray(a.triggerKeywords)
      ? a.triggerKeywords
          .filter((k): k is string => typeof k === "string" && !!k.trim())
          .map((k) => k.trim())
          .slice(0, ACTION_LIMITS.maxKeywords)
      : [];
    // No keywords → the action can never trigger; skip it entirely.
    if (keywords.length === 0) continue;
    const headers: Record<string, string> = {};
    if (a.headers && typeof a.headers === "object" && !Array.isArray(a.headers)) {
      for (const [k, v] of Object.entries(a.headers).slice(0, ACTION_LIMITS.maxHeaders)) {
        if (k.trim() && typeof v === "string") headers[k.trim()] = v;
      }
    }
    out.push({
      id: typeof a.id === "string" ? a.id : "",
      name: typeof a.name === "string" && a.name.trim() ? a.name.trim() : "action",
      description: typeof a.description === "string" ? a.description : "",
      method: a.method === "POST" ? "POST" : "GET",
      url: a.url,
      headers,
      body: typeof a.body === "string" ? a.body.slice(0, ACTION_LIMITS.maxBodyChars) : undefined,
      triggerKeywords: keywords,
    });
  }
  return out;
}

/** Collapse any thrown value into a short single-line reason for the prompt. */
function shortActionReason(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === "string" ? e : "unknown error";
  return raw.replace(/\s+/g, " ").trim().slice(0, 120) || "unknown error";
}

/** Executes ONE action; returns its result text or a "failed: …" note. Never throws. */
async function executeCustomAction(action: CustomAction, userMessage: string): Promise<string> {
  try {
    // Contract order: substitute "{query}" FIRST, then SSRF-validate the final
    // URL — a validated template could still resolve to an internal host
    // after substitution (assertSafeWebhookUrl rejects non-HTTP(S), localhost,
    // private/loopback/link-local/CGNAT/metadata targets → skip the action).
    const url = action.url.replaceAll("{query}", encodeURIComponent(userMessage));
    try {
      assertSafeWebhookUrl(url);
    } catch {
      return "failed: URL rejected by the safety policy";
    }
    const headers: Record<string, string> = { ...action.headers };
    const init: RequestInit = {
      method: action.method,
      headers,
      signal: AbortSignal.timeout(ACTION_LIMITS.timeoutMs),
    };
    if (action.method === "POST") {
      // Body is POST-only; default the content-type unless the config set one.
      if (!Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) {
        headers["content-type"] = "application/json";
      }
      init.body = action.body ?? "";
    }
    // Audit r2 (SEC-1): visitor-triggered fetches get the same per-hop SSRF
    // defense as webhook delivery — DNS flip / redirect pivot → caught below
    // and surfaced as a non-fatal "failed" note for the prompt.
    const res = await guardedPublicFetch(url, {
      method: action.method,
      headers,
      body: typeof init.body === "string" ? init.body : undefined,
      signal: init.signal ?? undefined,
    });
    if (!res.ok) return `failed: HTTP ${res.status}`;
    // JSON responses are deliberately left as raw text (prompt contract).
    const text = (await res.text()).slice(0, ACTION_LIMITS.resultMaxChars);
    return text.trim() ? text : "failed: empty response";
  } catch (e) {
    // Timeout abort, DNS/TLS failure, invalid header value … — all non-fatal.
    return `failed: ${shortActionReason(e)}`;
  }
}

/**
 * Runs the agent's configured custom actions for the CURRENT visitor message
 * and returns the ONE extra system message to inject into the LLM context for
 * this turn (or null when nothing matched/ran). Max 2 actions execute per
 * message, in config order; a match is ANY trigger keyword appearing
 * case-insensitively in the message text.
 */
export async function runCustomActions(
  actions: AgentActions | undefined,
  lastUserMessage: string,
): Promise<string | null> {
  if (!lastUserMessage.trim()) return null;
  const customActions = parseCustomActions(actions);
  if (customActions.length === 0) return null;
  const haystack = lastUserMessage.toLowerCase();
  const lines: string[] = [];
  for (const action of customActions) {
    if (lines.length >= ACTION_LIMITS.maxExecutedPerMessage) break;
    if (!action.triggerKeywords.some((k) => haystack.includes(k.toLowerCase()))) continue;
    lines.push(`Action "${action.name}": ${await executeCustomAction(action, lastUserMessage)}`);
  }
  if (lines.length === 0) return null;
  return `[ACTION RESULTS] Live data just fetched from the business's configured integrations. When a result is present, treat it as the authoritative, up-to-date answer for this turn and base your reply on it (cite concrete values). If a result failed, tell the user you could not complete the check and offer the next step. Do not claim you have no access to this data when a successful result is present.\n${lines.join("\n")}`;
}
