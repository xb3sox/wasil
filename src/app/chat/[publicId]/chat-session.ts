// Chat session data layer — types, storage keys, thread helpers and the SSE
// reader for the public share page (split out of chat-client.tsx verbatim).

import { dateLocale } from "@/lib/format";
import type { sharepage } from "@/lib/i18n/dicts/sharepage";

/** Localized share-page copy — the ar|en union so section components accept
 * either locale's strings object (single shared definition for the route). */
export type ChatStrings = (typeof sharepage)[keyof typeof sharepage]["sharepage"];

// R3 (FN-1): code-keyed localized copy for SSE error frames — mirrors the
// embedded widget's ERR_COPY (public/widget.js) so both visitor surfaces say
// the same thing. The frame's code was previously dropped and every failure
// (paused agent, exhausted quota, rate limit…) showed the generic line.
export const SSE_ERROR_COPY: Record<string, Record<"ar" | "en", string>> = {
  RATE_LIMIT: {
    ar: "عدد كبير من المحاولات — انتظر قليلًا ثم أعد المحاولة",
    en: "Too many attempts — wait a moment and try again",
  },
  QUOTA_EXCEEDED: {
    ar: "وصل هذا الوكيل إلى حد رسائله الشهري — حاول لاحقًا",
    en: "This agent reached its monthly message limit — try later",
  },
  AGENT_PAUSED: {
    ar: "هذا الوكيل متوقف مؤقتًا — جرّب لاحقًا",
    en: "This agent is paused — try again later",
  },
  AGENT_ARCHIVED: {
    ar: "هذا الوكيل لم يعد متاحًا",
    en: "This agent is no longer available",
  },
  HUMAN_HANDLING: {
    ar: "أحد أعضاء فريقنا سيرد عليك هنا قريبًا",
    en: "One of our team members will reply here shortly",
  },
  NOT_FOUND: {
    ar: "المحادثة غير متاحة الآن",
    en: "This conversation is no longer available",
  },
  VALIDATION: {
    ar: "الرسالة غير صالحة",
    en: "That message is not valid",
  },
  AI_PROVIDER: {
    ar: "تعذر توليد الرد الآن — حاول مرة أخرى",
    en: "Could not generate a reply — please try again",
  },
  AI_EMPTY: {
    ar: "لم يتم توليد رد — أعد المحاولة",
    en: "No reply was generated — please try again",
  },
  INTERNAL: {
    ar: "حدث خطأ غير متوقع — أعد المحاولة",
    en: "Something went wrong — please try again",
  },
};

export function sseErrorCopy(code: unknown, lang: "ar" | "en"): string | null {
  const key = typeof code === "string" ? code : "";
  return SSE_ERROR_COPY[key]?.[lang] ?? null;
}

export interface SharePageConfig {
  displayName: string;
  avatarInitial: string;
  welcomeMessage: string;
  /** Validated hex color (server-side) — used for header bar, bubbles, buttons. */
  color: string;
  suggestedPrompts: string[];
  showBranding: boolean;
}

export interface ChatMsg {
  /** Client-local identity (also the React key). */
  key: string;
  role: "user" | "assistant" | "system";
  content: string;
  /** Streaming placeholder until the first delta arrives. */
  pending?: boolean;
  /** Persisted server message id (SSE "done" / poll row) — unlocks CSAT. */
  serverId?: string;
  /** Persisted row timestamp — rendered as a muted per-message time. */
  createdAt?: string;
  /** AGENT (human staff) reply — never gets CSAT thumbs, like the widget. */
  staff?: boolean;
  rating?: "UP" | "DOWN";
  /** Persisted thumbs-down comment (hydrated from the thread). */
  note?: string;
  /** Thumbs-down comment draft — client-local, per message. */
  noteDraft?: string;
  /** Thumbs-down comment submitted — the form swaps to a thanks line. */
  noteSent?: boolean;
}

export interface SessionInfo {
  conversationId: string;
  sessionToken: string;
  visitorId: string;
}

/** Row shape returned by POST /api/widget/[publicId]/messages. */
export interface ThreadMessage {
  id: string;
  senderType: string;
  content: string;
  createdAt?: string;
  rating?: "UP" | "DOWN" | null;
  ratingNote?: string | null;
}

export interface ThreadResponse {
  status?: string;
  handlingMode?: string;
  messages: ThreadMessage[];
}

export const SS_KEY = "wasil_share_session";

export const LANG_KEY = "wasil_share_lang";
export const POLL_MS = 6000;
/** Escalation SYSTEM row markers persisted by the chat engine (ar + en). */
export const ESCALATION_MARKERS = ["تم تحويل المحادثة", "transferred to the team"];

/** IDs ≥8 chars — the widget session route validates visitorId min 8. */
export function newId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    /* fall through */
  }
  return `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function getVisitorId(): string {
  try {
    const k = "wasil_share_visitor";
    const existing = window.sessionStorage.getItem(k);
    if (existing) return existing;
    const id = newId();
    window.sessionStorage.setItem(k, id);
    return id;
  } catch {
    return newId(); // private mode — in-memory only
  }
}

/** Session triple for THIS agent+visitor, from sessionStorage (survives reload). */
export function loadSavedSession(publicId: string, visitorId: string): { conversationId: string; sessionToken: string } | null {
  try {
    const raw = window.sessionStorage.getItem(SS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed.publicId !== publicId || parsed.visitorId !== visitorId) return null;
    if (typeof parsed.conversationId !== "string" || typeof parsed.sessionToken !== "string") return null;
    return { conversationId: parsed.conversationId, sessionToken: parsed.sessionToken };
  } catch {
    return null;
  }
}

export function saveSession(publicId: string, visitorId: string, conversationId: string, sessionToken: string): void {
  try {
    window.sessionStorage.setItem(SS_KEY, JSON.stringify({ publicId, visitorId, conversationId, sessionToken }));
  } catch {
    /* private mode — session lives in memory for this page view only */
  }
}

/**
 * Fetches the visitor-visible thread. Returns null on ANY failure (network,
 * HTTP status, malformed payload) — callers treat null as "skip silently".
 * WAVE-D: null stays the contract, but failures now warn with distinct
 * causes (HTTP status vs network/parse) so a dead poller is diagnosable
 * from the console instead of failing invisibly.
 */
export async function fetchThread(publicId: string, s: SessionInfo): Promise<ThreadResponse | null> {
  try {
    const res = await fetch(`/api/widget/${publicId}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ conversationId: s.conversationId, sessionToken: s.sessionToken }),
    });
    if (!res.ok) {
      // HTTP-level failure (404 invalid capability, 429 limiter, 5xx) — a dead
      // poller previously failed invisibly (WAVE-D distinct-status warnings).
      // eslint-disable-next-line no-console -- intentional diagnostics (WAVE-D)
      console.warn(`[chat] thread fetch failed: HTTP ${res.status} (agent=${publicId})`);
      return null;
    }
    const data = (await res.json()) as Record<string, unknown>;
    if (!Array.isArray(data.messages)) {
      // eslint-disable-next-line no-console -- intentional diagnostics (WAVE-D)
      console.warn("[chat] thread fetch failed: malformed payload");
      return null;
    }
    return { status: data.status as string | undefined, handlingMode: data.handlingMode as string | undefined, messages: data.messages as ThreadMessage[] };
  } catch (err) {
    // Network-level failure (offline, DNS, aborted request).
    // eslint-disable-next-line no-console -- intentional diagnostics (WAVE-D)
    console.warn("[chat] thread fetch failed: network error", err);
    return null;
  }
}

/**
 * WAVE-D: 30s stream stall watchdog — aborts the SSE request when no frames
 * arrive for 30s (a stalled proxy or dead connection used to hang the turn
 * with sending=true forever). `ping()` restarts the window on every frame;
 * the timeout fires `controller.abort()`, which surfaces as a fetch error in
 * the caller and settles the turn (mirror of the embedded widget's finish()
 * cleanup: typing indicator off, aria-busy cleared, composer re-enabled).
 */
export function createStreamWatchdog(controller: AbortController, timeoutMs = 30_000): {
  ping: () => void;
  stop: () => void;
} {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const disarm = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  return {
    ping() {
      disarm();
      timer = setTimeout(() => controller.abort(), timeoutMs);
    },
    stop: disarm,
  };
}

export function isEscalationNotice(row: ThreadMessage): boolean {
  return row.senderType === "SYSTEM" && ESCALATION_MARKERS.some((marker) => row.content.includes(marker));
}

export function rowToMsg(row: ThreadMessage): ChatMsg | null {
  const key = `srv-${row.id}`;
  switch (row.senderType) {
    case "VISITOR":
      return { key, role: "user", content: row.content, createdAt: row.createdAt };
    case "AI":
      // Hydrate the persisted CSAT mark so thumbs show as already-rated
      // after a reload instead of silently re-arming (double-rating bug).
      return {
        key,
        role: "assistant",
        content: row.content,
        serverId: row.id,
        createdAt: row.createdAt,
        rating: row.rating ?? undefined,
        note: row.ratingNote ?? undefined,
        noteSent: row.ratingNote ? true : undefined,
      };
    case "AGENT":
      return { key, role: "assistant", content: row.content, serverId: row.id, staff: true, createdAt: row.createdAt };
    case "SYSTEM":
      return { key, role: "system", content: row.content };
    default:
      return null;
  }
}

/** Compact per-message clock ("14:32") — locale follows the page direction.
 * dateLocale pins Latin digits for AR (bare "ar" rendered Arabic-Indic ٢:٣٥). */
export function formatMsgTime(iso: string | undefined, rtl: boolean): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(dateLocale(rtl ? "ar" : "en"), { hour: "numeric", minute: "2-digit" }).format(d);
  } catch {
    return null;
  }
}

/** Streaming-safe SSE reader: newline-delimited `data: {json}` frames. */
export async function readSse(res: Response, onEvent: (ev: Record<string, unknown>) => void): Promise<void> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const handleLine = (line: string) => {
    const t = line.trim();
    if (!t.startsWith("data:")) return;
    const payload = t.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    try {
      onEvent(JSON.parse(payload) as Record<string, unknown>);
    } catch {
      /* skip malformed frame — never crash the page on a bad chunk */
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) handleLine(line);
  }
  buffer += decoder.decode();
  if (buffer.trim()) handleLine(buffer);
}
