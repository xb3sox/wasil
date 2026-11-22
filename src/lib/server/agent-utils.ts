import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { HttpError } from "./http";
import { API_ERROR_CODES } from "@/lib/types";
import { WIDGET_DEFAULT_COLOR } from "@/lib/widget-brand";
import { parseJson } from "./json";
import type { AgentActions, WidgetConfig } from "@/lib/types";

/**
 * Typed shapes for the agent config blobs. `z.record(z.unknown())` previously
 * allowed up to the 1 MB body cap of arbitrary JSON — including unbounded
 * `appointmentServices`, which is injected verbatim into the LLM system prompt
 * (token burn / latency self-DoS). These schemas bound both size and shape;
 * unknown keys are stripped, and PATCH merges via spread so existing rows stay
 * backward-compatible.
 */
/**
 * Custom AI action — the agent may call visitor-configured HTTP endpoints
 * (Task 4-b contract). Hard bounds everywhere: this blob is injected into LLM
 * tooling context, so unbounded strings would be the same token-burn vector
 * the appointmentServices cap below guards against. `headers` is a record so
 * duplicate keys collapse; the refine caps it at 5 entries.
 */
export const customActionSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().min(1).max(200),
  method: z.enum(["GET", "POST"]),
  url: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .regex(/^https?:\/\//i, "url must start with http:// or https://"),
  headers: z
    .record(z.string().trim().min(1).max(50), z.string().trim().min(1).max(200))
    .refine((h) => Object.keys(h).length <= 5, "headers: max 5 entries")
    .optional(),
  body: z.string().max(1000).optional(),
  triggerKeywords: z.array(z.string().trim().min(2).max(40)).min(1).max(10),
});

export const agentActionsSchema = z
  .object({
    captureLead: z.boolean().optional(),
    appointmentBooking: z.boolean().optional(),
    appointmentServices: z.array(z.string().min(1).max(120)).max(50).optional(),
    escalateOnUnknown: z.boolean().optional(),
    // Visitor-defined HTTP actions — max 3 per agent.
    customActions: z.array(customActionSchema).max(3).optional(),
  })
  .optional();

/**
 * ISSUE-127 C3 — pre-chat form (widgetConfig.preChat). Absent = disabled: the
 * product is PII-free by default and the form is an explicit per-agent opt-in.
 * Refine: an ENABLED form must ask for at least one field — a form with
 * nothing to fill is a dead screen between the visitor and the chat.
 */
const widgetPreChatSchema = z
  .object({
    enabled: z.boolean(),
    askName: z.boolean(),
    askPhone: z.boolean(),
  })
  .refine((p) => !p.enabled || p.askName || p.askPhone, {
    message: "preChat: enable at least one field (askName or askPhone)",
  });

export const agentWidgetConfigSchema = z
  .object({
    color: z.string().max(32).optional(),
    position: z.enum(["start", "end"]).optional(),
    welcomeMessage: z.string().max(300).optional(),
    displayName: z.string().max(60).optional(),
    // Prompt starters (Chatbase parity) — max 4, each trimmed to 120 chars.
    suggestedPrompts: z.array(z.string().min(1).max(120)).max(4).optional(),
    // White-label toggle — absent = show "مدعوم بواسطة واصل" badge.
    showBranding: z.boolean().optional(),
    // Auto-open the panel N seconds after page load (0 = off, the default).
    // Optional (not .default) so partial PATCHes from other callers never
    // resurrect a previously-saved delay back to 0 — the config route and the
    // widget script apply the 0 default at read time.
    delay: z.number().int().min(0).max(60).optional(),
    // White-label v2 — hides the attribution badge even when showBranding is
    // unset (default false at read time).
    hideBranding: z.boolean().optional(),
    // Bubble letter (up to 2 graphemes). Empty string is VALID and means "use
    // the displayName-derived letter" — it must not be dropped: the PATCH
    // merge is spread-based, so only an explicit "" can clear a saved initial.
    avatarInitial: z.string().trim().max(2).optional(),
    // ISSUE-127 C3 — pre-chat name/phone form (opt-in; absent = disabled).
    preChat: widgetPreChatSchema.optional(),
  })
  .optional();

export interface ValidAgentConfig {
  name: string;
  description?: string | null;
  purpose: string;
  defaultLanguage: string;
  tone: string;
  responseLength: string;
  greeting?: string | null;
  instructions?: string | null;
  escalationRules?: string | null;
  temperature: number;
  actions: AgentActions;
  widgetConfig: WidgetConfig;
  allowedOrigins: string[];
  usageLimitMessages?: number | null;
}

/** Publish requires valid configuration (spec §7).
 *
 * R-1 review F1 (ISSUE-125): the blobs are validated TOO, not just the six
 * scalars — publish and rollback both re-validate configs that round-tripped
 * through JSON (snapshots), and a hand-corrupted snapshot with an unbounded
 * `appointmentServices`, >3 `customActions`, or oversize widget strings must
 * not flow back into the live agent row bypassing the PATCH zod bounds.
 * Bounds mirror the PATCH route exactly: agentActionsSchema /
 * agentWidgetConfigSchema + allowedOrigins (array ≤20 × string ≤200). */
export function validateForPublish(agent: ValidAgentConfig): string[] {
  const errors: string[] = [];
  if (!agent.name?.trim()) errors.push("اسم الوكيل مطلوب");
  if (!["SUPPORT", "SALES", "APPOINTMENTS", "GENERAL"].includes(agent.purpose)) errors.push("هدف الوكيل غير صالح");
  if (!["ar", "en"].includes(agent.defaultLanguage)) errors.push("لغة الوكيل غير صالحة");
  if (!["PROFESSIONAL", "FRIENDLY", "CONCISE", "SAUDI"].includes(agent.tone)) errors.push("النبرة غير صالحة");
  if (!["CONCISE", "BALANCED", "DETAILED"].includes(agent.responseLength)) errors.push("طول الرد غير صالح");
  if (agent.temperature < 0 || agent.temperature > 1) errors.push("درجة الإبداع غير صالحة");
  if (!agentActionsSchema.safeParse(agent.actions).success) errors.push("إجراءات الوكيل غير صالحة");
  if (!agentWidgetConfigSchema.safeParse(agent.widgetConfig).success) errors.push("إعدادات الويدجت غير صالحة");
  if (
    !Array.isArray(agent.allowedOrigins) ||
    agent.allowedOrigins.length > 20 ||
    agent.allowedOrigins.some((o) => typeof o !== "string" || o.length > 200)
  ) {
    errors.push("النطاقات المسموحة غير صالحة");
  }
  return errors;
}

/** Resolve an agent within the tenant boundary — never trusts client-provided orgId. */
export async function getOrgAgent(orgId: string, agentId: string) {
  const agent = await db.agent.findUnique({ where: { id: agentId } });
  if (!agent || agent.orgId !== orgId) return null;
  return agent;
}

export function publicAgentData(agent: { publicId: string; name: string; greeting: string | null; widgetConfig: string; status: string; defaultLanguage: string }) {
  const cfg = parseJson<WidgetConfig>(agent.widgetConfig, {});
  return {
    publicId: agent.publicId,
    displayName: cfg.displayName || agent.name,
    greeting: agent.greeting || cfg.welcomeMessage || "",
    color: cfg.color || WIDGET_DEFAULT_COLOR,
    position: cfg.position || "end",
    welcomeMessage: cfg.welcomeMessage || agent.greeting || "مرحبًا! كيف أقدر أخدمك اليوم؟",
    status: agent.status,
    defaultLanguage: agent.defaultLanguage,
  };
}

export function genPublicId(): string {
  // crypto.randomBytes, not Math.random — publicId gates the PUBLIC widget
  // endpoints (config/session/message), so it must be unguessable:
  // Math.random is not a CSPRNG and its output is predictable from a few
  // observed values. 12 chars of base32 alphabet from 60 bits of CSPRNG entropy.
  const chars = "abcdefghijklmnopqrstuvwxyz234567";
  const bytes = randomBytes(12);
  let s = "";
  for (let i = 0; i < 12; i++) s += chars[bytes[i] % chars.length];
  return s;
}

/**
 * Enforce the agent's origin allowlist on public widget endpoints (config,
 * session, message). Policy: empty allowlist = allow all; non-browser clients
 * that send neither Origin nor Referer (server integrations) are allowed; a
 * present Origin/Referer must match an allowlisted host (a present-but-
 * unparseable Origin — e.g. sandboxed "null" — fails closed with 403).
 *
 * Tradeoff note: the empty-allowlist default is intentionally permissive
 * because the widget is a PUBLIC EMBED — a restrictive default would break
 * every customer install, and Origin/Referer headers are trivially spoofable
 * by non-browser clients anyway. This check is therefore UX-level hardening
 * (misconfigured embeds, casual hotlinking), NOT the abuse boundary: the real
 * defense against widget flooding is the per-IP daily ceiling + per-org daily
 * cap + plan quota enforced in the widget message route (see
 * /api/widget/[publicId]/message).
 */
export function assertAllowedOrigin(
  allowedOrigins: string,
  req: { headers: { get(name: string): string | null } },
): void {
  const allowed = parseJson<string[]>(allowedOrigins, []);
  if (allowed.length === 0) return;
  const origin = req.headers.get("origin") ?? req.headers.get("referer") ?? "";
  if (!origin) return; // non-browser client — no origin to check
  const host = (() => {
    try {
      return new URL(origin).host;
    } catch {
      return "";
    }
  })();
  const ok = allowed.some((a) => host === a.replace(/^https?:\/\//, ""));
  if (!ok) throw new HttpError(API_ERROR_CODES.FORBIDDEN, "origin_not_allowed", 403);
}

/**
 * CORS headers for the public widget endpoints. The widget script runs on
 * customer sites and fetches the API cross-origin, so responses must echo the
 * request Origin when it is permitted (same policy as `assertAllowedOrigin`:
 * empty allowlist = allow all; otherwise host must match). Without these
 * headers the browser blocks the response and the widget can never work off-site.
 */
export function widgetCorsHeaders(
  allowedOrigins: string,
  req: { headers: { get(name: string): string | null } },
): Record<string, string> {
  const headers: Record<string, string> = {
    "access-control-allow-headers": "content-type",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-max-age": "86400",
    // ISSUE-018: let embedded widget JS read the correlated request id.
    "access-control-expose-headers": "x-request-id",
    vary: "origin",
  };
  const origin = req.headers.get("origin") ?? "";
  if (!origin) return headers;
  let host = "";
  try {
    host = new URL(origin).host;
  } catch {
    return headers;
  }
  const allowed = parseJson<string[]>(allowedOrigins, []);
  if (allowed.length === 0 || allowed.some((a) => host === a.replace(/^https?:\/\//, ""))) {
    headers["access-control-allow-origin"] = origin;
  }
  return headers;
}

/** Attach CORS headers to any Response (mutable in route handlers). */
export function withCors(res: Response, cors: Record<string, string>): Response {
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  return res;
}
