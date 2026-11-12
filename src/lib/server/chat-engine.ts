import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { retrieve, citationsOf } from "./rag";
import { runAgentTurn, parseDirectives, detectLanguage, ESCALATION_REASONS, type StreamEvent } from "./ai";
import { estimateCost, chatQuotaViolation, type Entitlements } from "./usage";
import { hashToken } from "./auth";
import { audit, AUDIT_ACTIONS } from "./audit";
import { createNotifications, emitWebhooks } from "./integrations";
import { toAgentDTO } from "./serialize";
import { assertSafeWebhookUrl, guardedPublicFetch } from "./ingest";
import { logError } from "./logger";
import type { MessageMeta, AgentActions } from "@/lib/types";

export interface ChatEngineParams {
  orgId: string;
  agentId: string;
  conversationId?: string | null;
  visitorId?: string | null;
  // Server-issued capability token (widget sessions) — stamped as a SHA-256
  // hash onto NEWLY created conversations so the fallback create path stays
  // bound too (raw token never touches the DB — same policy as Session rows).
  sessionToken?: string | null;
  // API-3 (audit): the public REST API (POST /api/v1/messages) runs stateless
  // one-shot turns — a fresh Conversation row per call. "API" is a NEW channel
  // marker (DB column is a free-form string) so retention/ops can target these
  // rows; the retention sweep already ages them by lastMessageAt, the channel
  // just makes them filterable.
  channel: "WIDGET" | "WHATSAPP" | "WHATSAPP_SIM" | "PLAYGROUND" | "API";
  message: string;
  contactId?: string | null;
  waMessageId?: string | null;
  stream?: boolean;
  // PERF-2 (audit): routes that already loaded org entitlements for their own
  // quota pre-check (widget message, v1/messages) pass them here so the
  // engine's defense-in-depth check doesn't re-run the same ~11 aggregate
  // queries per turn. OPTIONAL on purpose: WhatsApp/webhook/playground callers
  // omit it and the engine computes internally as before.
  precomputedEntitlements?: Entitlements;
}

const LEAD_FIELDS = ["name", "phone", "email"];

/**
 * WhatsApp conversation continuity (webhook + simulator).
 *
 * Every inbound WhatsApp message used to call `runChatTurn` WITHOUT a
 * conversationId, so the engine's fallback-create path spawned a NEW
 * conversation per message — one customer chat became dozens of inbox threads.
 * Resolve the contact's most recent still-open thread (any non-RESOLVED
 * status: AI_HANDLING / ESCALATED / HUMAN_HANDLING / WAITING / legacy OPEN)
 * for the same channel, or create one once per contact — mirroring the widget
 * session route. RESOLVED threads are deliberately excluded: a resolved
 * conversation gets a fresh thread (and the engine reopens AI-handled ones
 * when a conversationId IS passed, which this helper never does for them).
 */
// R3 (DB-3): keyed locks for WhatsApp thread RESOLUTION — the turn mutex
// below only serializes turns on an existing thread id, not the find-or-create.
const threadLocks = new Map<string, Promise<void>>();

export async function resolveWhatsAppConversation(params: {
  orgId: string;
  agentId: string;
  contactId: string;
  channel: "WHATSAPP" | "WHATSAPP_SIM";
}): Promise<string> {
  // R3 (DB-3): two concurrent deliveries from the same contact with no open
  // thread both missed findFirst and both created — the contact's history
  // split across two threads. The turn mutex (below) only serializes turns on
  // an EXISTING thread id, so thread RESOLUTION gets its own keyed lock —
  // same single-process posture (D18).
  const { orgId, agentId, contactId, channel } = params;
  const lockKey = `wa-thread:${orgId}:${channel}:${contactId}`;
  const prev = threadLocks.get(lockKey) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((res) => {
    release = res;
  });
  threadLocks.set(lockKey, gate);
  try {
    await prev.catch(() => {});
    const open = await db.conversation.findFirst({
      where: { orgId, contactId, channel, status: { not: "RESOLVED" } },
      orderBy: { lastMessageAt: "desc" },
      select: { id: true },
    });
    if (open) return open.id;
    const created = await db.conversation.create({
      data: { orgId, agentId, contactId, channel, status: "AI_HANDLING", handlingMode: "AI" },
    });
    return created.id;
  } finally {
    release();
    if (threadLocks.get(lockKey) === gate) threadLocks.delete(lockKey);
  }
}

/** Localized labels for the escalation reason enum (inbox displays these). */
const ESCALATION_LABELS: Record<string, [string, string]> = {
  [ESCALATION_REASONS.CUSTOMER_REQUEST]: ["طلب العميل التحدث مع موظف", "Customer requested a human"],
  [ESCALATION_REASONS.INSUFFICIENT_INFO]: ["المعلومة غير متوفرة في قاعدة المعرفة", "Information not available in the knowledge base"],
  [ESCALATION_REASONS.BUSINESS_RULE]: ["طلب خارج نطاق صلاحيات الوكيل", "Request beyond the agent's scope"],
  [ESCALATION_REASONS.ACTION_APPROVAL]: ["الإجراء يحتاج موافقة الفريق", "Action requires team approval"],
  [ESCALATION_REASONS.REPEATED_UNRESOLVED]: ["تعذّر فهم الطلب بعد محاولات متكررة", "Request not understood after repeated attempts"],
};

// ── Per-conversation turn mutex ──
// Two concurrent inbound messages on the same thread (visitor double-send, a
// Meta retry racing a fresh message) must not interleave: each turn reads
// history and appends messages, so parallel turns reply out of order, bill
// twice and can flip each other's handling state. The whole turn body runs
// under the conversation's lock (single-process sandbox — no DB claim needed).
const turnLocks = new Map<string, Promise<void>>();

async function acquireTurnLock(conversationId: string): Promise<() => void> {
  // Publish our gate BEFORE waiting (the next acquirer must chain onto it),
  // then wait on the previous holder's gate. (Chaining `prev.then(() => gate)`
  // and awaiting THAT would wait for our own release — a guaranteed deadlock:
  // the body never starts, so the finally that releases the lock never runs.)
  const prev = turnLocks.get(conversationId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((res) => {
    release = res;
  });
  turnLocks.set(conversationId, gate);
  let acquired = false;
  try {
    await prev.catch(() => {});
    acquired = true;
  } finally {
    // If the consumer abandoned the turn while queued (generator return()
    // during the wait), hand the lock over — otherwise the next acquirer
    // would wait on our gate forever.
    if (!acquired) release();
  }
  return () => {
    release();
    if (turnLocks.get(conversationId) === gate) turnLocks.delete(conversationId);
  };
}

const DIRECTIVE_TOKEN_RE = /^\[\[(LEAD|APPT|ESCALATE(?::[A-Z_]+)?)\]\]$/;

/**
 * Single source of truth for what the visitor sees. Applied IDENTICALLY to the
 * live stream and the persisted row, so a reload after the stream shows exactly
 * what was streamed (previously the two paths diverged: the stream scrubbed
 * "[[...]]" pairs anywhere while persistence only stripped line-anchored
 * directives, leaking raw "[[LEAD]] …" text on reload).
 *
 * Rules:
 * - A complete [[LEAD]] / [[APPT]] / [[ESCALATE(:REASON)]] token swallows the
 *   rest of its line (the directive payload must never reach the visitor).
 * - Any other complete "[[...]]" pair drops only the token.
 * - An unterminated trailing "[[…" is dropped.
 */
function createDirectiveScrubber() {
  let buf = "";
  let droppingLine = false; // inside a directive line — swallowing to EOL
  const feed = (chunk: string): string => {
    buf += chunk;
    let out = "";
    for (;;) {
      if (droppingLine) {
        const nl = buf.indexOf("\n");
        if (nl < 0) {
          buf = "";
          return out;
        }
        buf = buf.slice(nl + 1);
        droppingLine = false;
        continue;
      }
      const idx = buf.indexOf("[[");
      if (idx < 0) {
        // No directive — emit all but the last 2 chars (possible partial "[[").
        const safeUpTo = Math.max(0, buf.length - 2);
        out += buf.slice(0, safeUpTo);
        buf = buf.slice(safeUpTo);
        return out;
      }
      out += buf.slice(0, idx);
      buf = buf.slice(idx);
      const end = buf.indexOf("]]", 2);
      if (end < 0) return out; // directive incomplete — hold until more text arrives
      const token = buf.slice(0, end + 2);
      buf = buf.slice(end + 2);
      if (DIRECTIVE_TOKEN_RE.test(token)) droppingLine = true;
      // Unknown "[[token]]" → token dropped, rest of the line stays visible.
    }
  };
  const flush = (): string => {
    // End of turn: resolve whatever is still held.
    let out = "";
    while (buf) {
      if (droppingLine) break;
      const idx = buf.indexOf("[[");
      if (idx < 0) {
        out += buf;
        break;
      }
      out += buf.slice(0, idx);
      buf = buf.slice(idx);
      const end = buf.indexOf("]]", 2);
      if (end < 0) break; // unterminated "[[…" — dropped
      const token = buf.slice(0, end + 2);
      buf = buf.slice(end + 2);
      if (DIRECTIVE_TOKEN_RE.test(token)) break; // rest of the directive line — dropped
    }
    buf = "";
    return out;
  };
  return { feed, flush };
}

/** Calendar-valid appointment slot check — regexes alone accept 2025-13-45. */
function validAppointmentSlot(date: string, time: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{1,2}:\d{2}$/.test(time)) return false;
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31 || hh > 23 || mm > 59) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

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

/**
 * Full agent turn as a stream of SSE events:
 * meta → deltas → actions → done. Shared by playground, website widget and WhatsApp handler.
 * Security: tenant-scoped resolution, human-handling suspension, quota check, deterministic actions.
 */
export async function* runChatTurn(params: ChatEngineParams): AsyncGenerator<StreamEvent> {
  const { orgId, agentId, channel, message } = params;
  const streamed = params.stream ?? false;

  const agent = await db.agent.findFirst({ where: { id: agentId, orgId } });
  if (!agent) {
    yield { type: "error", code: "NOT_FOUND", message: "الوكيل غير موجود" };
    return;
  }
  const agentDto = toAgentDTO(agent);

  if (agentDto.status === "PAUSED" || agentDto.status === "ARCHIVED") {
    yield {
      type: "error",
      code: "AGENT_PAUSED",
      message: agentDto.status === "PAUSED" ? "الوكيل موقوف مؤقتًا حاليًا — جرّب لاحقًا أو تواصل مع الفريق." : "هذا الوكيل مؤرشف.",
    };
    return;
  }

  // Quota enforcement for every entry point (defense-in-depth — routes also
  // pre-check for clean HTTP 429s before the SSE stream starts). Runs before
  // any billable work: no conversation, no visitor message, no usage row.
  const quota = await chatQuotaViolation(orgId, agentId, params.precomputedEntitlements);
  if (quota) {
    yield { type: "error", code: "QUOTA_EXCEEDED", message: quota.message };
    return;
  }

  // ── Usage reservation (TOCTOU fix) ──
  // The quota check above reads a SUM; N concurrent turns across different
  // conversations all used to pass it and overshoot the monthly cap by the
  // full generation window (up to 60 s each). Reserving the one billable unit
  // BEFORE generation makes every concurrent turn visible to the next check —
  // overshoot shrinks to the check→reserve window (ms). On success the row is
  // settled with the actual token counts; on failure it is released (failed
  // turns never billed here). A process crash leaves ≤1 conservative unit.
  const reservation = await db.usageRecord.create({
    data: { orgId, agentId, operation: "CHAT", billableUnits: 1 },
  });
  let settled = false;
  const settleReservation = async (actual?: { inputTokens: number; outputTokens: number }) => {
    if (settled) return;
    settled = true;
    try {
      if (actual) {
        await db.usageRecord.update({
          where: { id: reservation.id },
          data: {
            inputTokens: actual.inputTokens,
            outputTokens: actual.outputTokens,
            providerCost: estimateCost(actual.inputTokens, actual.outputTokens),
          },
        });
      } else {
        await db.usageRecord.delete({ where: { id: reservation.id } });
      }
    } catch {
      /* reservation already gone — conservative either way */
    }
  };

  let conversation = params.conversationId
    ? await db.conversation.findFirst({ where: { id: params.conversationId, orgId } })
    : null;
  if (!conversation) {
    const convData = {
      orgId,
      agentId,
      channel,
      visitorId: params.visitorId ?? null,
      sessionTokenHash: params.sessionToken ? hashToken(params.sessionToken) : null,
      contactId: params.contactId ?? null,
      status: "AI_HANDLING",
      handlingMode: "AI",
    };
    try {
      conversation = await db.conversation.create({ data: convData });
    } catch (e) {
      // Unique collision on sessionTokenHash: the capability already exists on
      // a thread (concurrent fallback-creates with the same stale token). The
      // token IS the capability — whoever presents it may resume that thread.
      if (params.sessionToken) {
        conversation = await db.conversation.findFirst({
          where: { orgId, agentId, channel: "WIDGET", sessionTokenHash: hashToken(params.sessionToken) },
        });
      }
      if (!conversation) throw e;
    }
  }
  yield { type: "meta", conversationId: conversation.id };

  const releaseTurn = await acquireTurnLock(conversation.id);
  try {
    // Persist the visitor's message FIRST: suspending the AI must never mean
    // losing the customer's text on the exact threads a human is about to
    // answer (previously the HUMAN_HANDLING guard returned before the insert
    // and the message was silently dropped).
    const visitorMsg = await db.message.create({
      data: {
        conversationId: conversation.id, orgId, senderType: "VISITOR", content: message,
        deliveryStatus: "SENT", providerMessageId: params.waMessageId ?? null,
        meta: JSON.stringify({ simulation: channel === "WHATSAPP_SIM" }),
      },
    });
    // Inbound activity must reorder the thread in the inbox even when the AI
    // never replies (human-handling / provider-failure paths used to leave it stale).
    await db.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });

    // In-lock suspension re-read (audit r5): the pre-lock row may be stale —
    // while this turn queued on the turn lock, a parallel turn can escalate
    // the thread or staff can take it over. The §12 suspension check must see
    // the state as of lock acquisition, not as of queue entry, or a queued
    // turn runs a full billed LLM reply on a thread the visitor was already
    // told a human now owns (streamed replies persist — see the re-read below).
    const live =
      (await db.conversation.findUnique({
        where: { id: conversation.id },
        select: { status: true, handlingMode: true },
      })) ?? conversation;

    // A resolved AI-handled thread reopens when the visitor writes again — the
    // conversation continues instead of the AI answering "under" a RESOLVED row.
    // Human-handled / escalated threads stay suspended (checked below).
    if (live.status === "RESOLVED" && live.handlingMode === "AI") {
      conversation = await db.conversation.update({
        where: { id: conversation.id },
        data: { status: "AI_HANDLING" },
      });
    }

    // Human owns this conversation → AI stays suspended (spec §12). An
    // ESCALATED conversation is also waiting for a human — the visitor was
    // already told a teammate will join, so the AI must not keep answering
    // underneath it (resume-ai resets both fields when staff hands it back).
    if (live.handlingMode === "HUMAN" || live.status === "ESCALATED") {
      yield { type: "error", code: "HUMAN_HANDLING", message: "المحادثة يديرها أحد موظفينا الآن." };
      return;
    }

    const retrieved = await retrieve(orgId, agentId, message, 6, 0.05);
    const citations = citationsOf(retrieved);
    yield { type: "meta", conversationId: conversation.id, sources: citations };

    const org = await db.organization.findUnique({ where: { id: orgId } });
    // Latest 16 turns (newest-first query, then chronological) — "asc" + take
    // would grab the OLDEST messages of a long conversation instead.
    const history = await db.message.findMany({
      where: { conversationId: conversation.id, senderType: { in: ["VISITOR", "AI", "AGENT"] } },
      orderBy: { createdAt: "desc" },
      take: 16,
    });
    const hist = history
      .reverse()
      .filter((m) => m.id !== visitorMsg.id)
      .map((m) => ({ role: (m.senderType === "VISITOR" ? "user" : "assistant") as "user" | "assistant", content: m.content }));

    const lang = detectLanguage(message);
    let full = "";
    let usage = { inputTokens: 0, outputTokens: 0 };
    let failed = false;

    const scrub = createDirectiveScrubber();
    let visible = ""; // exactly what the visitor received — persisted verbatim

    // ── Custom AI actions (webhook integrations) ──
    // Fired for THIS turn, before generation, so results can steer the reply.
    // Entirely best-effort: runCustomActions itself never throws, and this
    // belt-and-suspenders catch guarantees the chat continues even if it did.
    let actionSystemMessage: string | null = null;
    try {
      actionSystemMessage = await runCustomActions(agentDto.actions, message);
    } catch (e) {
      logError("[chat-engine] custom action execution error", { err: e });
    }

    // Turn-scoped injection: the "[ACTION RESULTS]" note is appended as the
    // LAST history entry — immediately before the new user message the model
    // sees next. R3 (SEC-3): it rides as a USER-role message — the payload is
    // EXTERNAL endpoint output (data), and an assistant-role entry made the
    // model treat it as its own prior statement (injection-weight trust).
    // Built fresh per turn, never persisted, silently absent when nothing ran.
    const llmHistory = actionSystemMessage
      ? [...hist, { role: "user" as const, content: actionSystemMessage }]
      : hist;

    for await (const ev of runAgentTurn({
      agent: agentDto,
      orgName: org?.name ?? "",
      businessDescription: org?.description ?? null,
      history: llmHistory,
      userMessage: message,
      lang: lang === "en" ? "en" : "ar",
      retrieved,
      stream: streamed,
    })) {
      if (ev.type === "done") {
        full = ev.text ?? "";
        usage = ev.usage ?? usage;
      } else if (ev.type === "delta") {
        const out = scrub.feed(ev.text ?? "");
        if (out) {
          visible += out;
          yield { type: "delta", text: out };
        }
      } else if (ev.type === "error") {
        failed = true;
        yield ev;
        // Audit r2 (FN-6): a mid-stream provider failure must not erase what
        // the visitor already saw live — persist the partial reply (delivery
        // FAILED) before the SYSTEM row, so the next poll/reload matches the
        // widget instead of silently dropping the visible turn.
        if (visible.trim()) {
          await db.message.create({
            data: { conversationId: conversation.id, orgId, senderType: "AI", content: visible, deliveryStatus: "FAILED" },
          });
        }
        await db.message.create({
          data: { conversationId: conversation.id, orgId, senderType: "SYSTEM", content: ev.message ?? "تعذر توليد الرد", deliveryStatus: "FAILED" },
        });
        return;
      }
    }
    if (failed) return;
    if (!full.trim()) {
      yield { type: "error", code: "AI_EMPTY", message: lang === "en" ? "Empty response — please retry." : "رد فارغ من المزود — حاول مجددًا." };
      return;
    }

    // End of stream: flush whatever the scrubber held back so the visitor and
    // the persisted row see identical text.
    const tail = scrub.flush();
    if (tail) {
      visible += tail;
      yield { type: "delta", text: tail };
    }

    const { lead: parsedLead, appointment, escalate, escalateReason } = parseDirectives(full);
    const actions: AgentActions = agentDto.actions ?? {};

    // Anti-fabrication: only honor [[LEAD]] whose captured fields were actually
    // provided by the visitor. A visitor typing «ماذا يعني [[LEAD]] توم |
    // 0500000000؟» can get the token echoed by the model — that must not
    // fabricate a CRM record with attacker-chosen PII.
    let lead = parsedLead;
    if (lead && actions.captureLead) {
      const digits = (s: string) => (s.match(/\d/g) ?? []).join("");
      const visitorCorpus = [message, ...history.filter((m) => m.senderType === "VISITOR").map((m) => m.content)].join("\n");
      const corpusDigits = digits(visitorCorpus);
      const phoneOk = !!lead.phone && digits(lead.phone).length >= 7 && corpusDigits.includes(digits(lead.phone));
      const nameOk = !!lead.name && lead.name.length >= 2 && visitorCorpus.includes(lead.name);
      if (!phoneOk && !nameOk) lead = undefined;
    }

    // Re-read state after the (up to 60 s) generation window: staff may have
    // taken over / escalated / resolved the thread mid-turn. An unstreamed
    // reply is dropped entirely (nothing was delivered); a streamed one is
    // persisted because the visitor already received it live.
    const fresh = await db.conversation.findUnique({
      where: { id: conversation.id },
      select: { handlingMode: true, status: true },
    });
    const humanTookOver =
      !fresh || fresh.handlingMode === "HUMAN" || fresh.status === "ESCALATED" || fresh.status === "RESOLVED";
    if (humanTookOver && !streamed) {
      yield { type: "error", code: "HUMAN_HANDLING", message: "المحادثة يديرها أحد موظفينا الآن." };
      return;
    }

    // Directive-only replies have no visitor-facing text — persist nothing
    // rather than raw machine tokens (the action flows add their own rows).
    let aiMsgId: string | undefined;
    if (visible) {
      const aiMsg = await db.message.create({
        data: {
          conversationId: conversation.id, orgId, senderType: "AI", content: visible,
          deliveryStatus: "SENT",
          meta: JSON.stringify({
            citations, tokens: usage.outputTokens,
            leadFields: actions.captureLead ? LEAD_FIELDS : undefined,
          } satisfies MessageMeta),
        },
      });
      aiMsgId = aiMsg.id;
      await db.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } });
    }

    // Settle the usage reservation with the actual token counts (billable unit
    // stays 1 — reserved before generation; the finally below releases it on
    // any failure path that never reaches this line).
    await settleReservation({ inputTokens: usage.inputTokens, outputTokens: usage.outputTokens });
    if (aiMsgId) {
      await db.analyticsEvent.create({ data: { orgId, agentId, eventType: "message_sent", entityRef: aiMsgId } });
    }

    // ── Deterministic business actions (audited) ──
    if (lead && actions.captureLead) {
      // One lead per conversation — the model may re-emit [[LEAD]] on later turns.
      const existingLead = await db.lead.findFirst({ where: { conversationId: conversation.id } });
      if (!existingLead) {
        // Audit r2 (DB-7): (orgId, phone) unique arbitrates concurrent captures
        // for the same number — the loser adopts the winner's contact row.
        let contact: { id: string } | null = null;
        if (!conversation.contactId) {
          try {
            contact = await db.contact.create({ data: { orgId, name: lead.name ?? "عميل محتمل", phone: lead.phone ?? null, channel, visitorId: params.visitorId ?? null } });
          } catch (err) {
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" && lead.phone) {
              contact = await db.contact.findFirst({ where: { orgId, phone: lead.phone }, select: { id: true } });
            } else {
              throw err;
            }
          }
        }
        // ARCH-02 (audit): capture the created row — the webhook payload used
        // to pass the CONVERSATION id as leadId, so consumers keyed records to
        // a nonexistent lead.
        const createdLead = await db.lead.create({
          data: {
            orgId, contactId: conversation.contactId ?? contact?.id ?? null, conversationId: conversation.id,
            name: lead.name ?? "عميل محتمل", phone: lead.phone ?? null, interest: message.slice(0, 120), status: "NEW", source: channel,
          },
        });
        if (contact) {
          await db.conversation.update({ where: { id: conversation.id }, data: { contactId: contact.id } });
          // Keep the in-memory row in sync — the appointment block below would
          // otherwise create a second contact for the same conversation.
          conversation.contactId = contact.id;
        }
        await db.analyticsEvent.create({ data: { orgId, agentId, eventType: "lead_created", entityRef: conversation.id } });
        await audit({ orgId, actorType: "SYSTEM", action: AUDIT_ACTIONS.LEAD_CREATE, resourceRef: conversation.id, metadata: { channel } });
        createNotifications(orgId, [{ type: "LEAD", title: `عميل محتمل جديد: ${lead.name ?? "بدون اسم"}`, body: lead.phone ?? undefined, resourceRef: conversation.id }]);
        emitWebhooks(orgId, "lead.created", { leadId: createdLead.id, name: createdLead.name, phone: createdLead.phone, conversationId: conversation.id, source: channel });
        yield { type: "action", action: "lead_created" };
      }
    }

    if (appointment && actions.appointmentBooking && validAppointmentSlot(appointment.date, appointment.time)) {
      const contact = conversation.contactId
        ? null
        : await db.contact.create({ data: { orgId, channel, visitorId: params.visitorId ?? null } });
      await db.appointmentRequest.create({
        data: {
          orgId, contactId: conversation.contactId ?? contact?.id ?? null, conversationId: conversation.id,
          service: appointment.service.slice(0, 160), preferredDate: appointment.date, preferredTime: appointment.time,
          status: "REQUESTED", timezone: org?.timezone ?? "Asia/Riyadh",
        },
      });
      if (contact) {
        await db.conversation.update({ where: { id: conversation.id }, data: { contactId: contact.id } });
        conversation.contactId = contact.id;
      }
      await db.analyticsEvent.create({ data: { orgId, agentId, eventType: "appointment_requested", entityRef: conversation.id } });
      await audit({ orgId, actorType: "SYSTEM", action: AUDIT_ACTIONS.APPOINTMENT_CREATE, resourceRef: conversation.id });
      createNotifications(orgId, [{ type: "APPOINTMENT", title: `طلب موعد جديد: ${appointment.service.slice(0, 60)}`, body: `${appointment.date} ${appointment.time}`, resourceRef: conversation.id }]);
      emitWebhooks(orgId, "appointment.created", { conversationId: conversation.id, service: appointment.service, date: appointment.date, time: appointment.time });
      yield { type: "action", action: "appointment_created" };
    }

    if (escalate) {
      // Conditional transition — a human who took over mid-turn must never be
      // clobbered back to ESCALATED by an in-flight machine reply.
      const reasonKey =
        escalateReason && ESCALATION_LABELS[escalateReason] ? escalateReason : ESCALATION_REASONS.CUSTOMER_REQUEST;
      const [arLabel, enLabel] = ESCALATION_LABELS[reasonKey];
      const esc = await db.conversation.updateMany({
        where: { id: conversation.id, handlingMode: "AI", status: { not: "ESCALATED" } },
        data: { status: "ESCALATED", escalationReason: lang === "en" ? enLabel : arLabel },
      });
      if (esc.count > 0) {
        await db.message.create({
          data: {
            conversationId: conversation.id, orgId, senderType: "SYSTEM",
            content: lang === "en" ? "Conversation transferred to the team — a teammate will join shortly." : "تم تحويل المحادثة لموظف — بانتظار انضمام أحد أعضاء الفريق",
          },
        });
        await db.analyticsEvent.create({ data: { orgId, agentId, eventType: "escalated", entityRef: conversation.id } });
        createNotifications(orgId, [{ type: "ESCALATION", title: "محادثة تحتاج تدخل فريق البشر", body: arLabel, resourceRef: conversation.id }]);
        emitWebhooks(orgId, "conversation.escalated", { conversationId: conversation.id, reason: reasonKey });
        yield { type: "action", action: "escalated" };
      }
    }

    yield { type: "done", messageId: aiMsgId, conversationId: conversation.id, usage: { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens } };
  } finally {
    releaseTurn();
    // Catch-all: every early return (human-handling, provider failure, empty
    // reply, consumer abort) lands here — release the reservation unless the
    // success path already settled it.
    await settleReservation();
  }
}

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
