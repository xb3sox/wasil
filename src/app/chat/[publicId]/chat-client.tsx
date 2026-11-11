"use client";

// Public agent share page — standalone chat client (Task 4-c, upgraded 2-d).
// Reuses the SAME public widget API as the embedded website widget (same
// origin, no auth): session (with echo-verified resume) → messages POST (poll)
// → message (SSE) → rate. Self-contained by design: strings come from the
// shared sharepage dict (plain data module — works on both sides), and there
// is deliberately NO link back to the dashboard — a visitor must only ever
// see the agent's brand.
//
// Route contracts (verified against src/app/api/widget/[publicId]/*):
// - POST /session  {visitorId[, conversationId, sessionToken]} →
//   {conversationId, sessionToken, ...} — a matching pair is echoed back,
//   anything else starts a FRESH thread (capability is never re-issued).
// - POST /messages {conversationId, sessionToken} →
//   {status, handlingMode, messages:[{id, senderType, content, createdAt}]}
//   — newest 50 chronological, VISITOR|AI|AGENT|SYSTEM (internal NOTE never
//   returned). POST keeps the capability pair out of URLs.
// - senderType SYSTEM rows carry escalation notices ("تم تحويل المحادثة…"),
//   staff replies arrive as senderType AGENT, conversation.handlingMode flips
//   to "HUMAN" on takeover — all three are honest handoff signals.

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { sharepage } from "@/lib/i18n/dicts/sharepage";
import {
  MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem,
  MessageScrollerProvider, MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Marker, MarkerContent } from "@/components/ui/marker";

// R3 (FN-1): code-keyed localized copy for SSE error frames — mirrors the
// embedded widget's ERR_COPY (public/widget.js) so both visitor surfaces say
// the same thing. The frame's code was previously dropped and every failure
// (paused agent, exhausted quota, rate limit…) showed the generic line.
const SSE_ERROR_COPY: Record<string, Record<"ar" | "en", string>> = {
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

function sseErrorCopy(code: unknown, lang: "ar" | "en"): string | null {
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

interface ChatMsg {
  /** Client-local identity (also the React key). */
  key: string;
  role: "user" | "assistant" | "system";
  content: string;
  /** Streaming placeholder until the first delta arrives. */
  pending?: boolean;
  /** Persisted server message id (SSE "done" / poll row) — unlocks CSAT. */
  serverId?: string;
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

interface SessionInfo {
  conversationId: string;
  sessionToken: string;
  visitorId: string;
}

/** Row shape returned by POST /api/widget/[publicId]/messages. */
interface ThreadMessage {
  id: string;
  senderType: string;
  content: string;
  createdAt?: string;
  rating?: "UP" | "DOWN" | null;
  ratingNote?: string | null;
}

interface ThreadResponse {
  status?: string;
  handlingMode?: string;
  messages: ThreadMessage[];
}

const SS_KEY = "wasil_share_session";

/** Fixed-light chrome palette (DS-13) — the share page is a DELIBERATE
 *  fixed-light surface (it renders on arbitrary merchant sites with no
 *  dashboard theme context), so app tokens are intentionally not used here.
 *  The values live in this one object instead of scattered gray and emerald
 *  literals, keeping the documented exception auditable. The merchant brand
 *  color stays inline (config.color — server-validated hex). */
const CHROME = {
  pageBg: "bg-[#f6f7f8]",
  surface: "bg-white",
  surfaceTranslucent: "bg-white/70",
  heading: "text-gray-900",
  body: "text-gray-700",
  secondary: "text-gray-600",
  muted: "text-gray-500",
  placeholder: "text-gray-400",
  border: "border-gray-200",
  fieldBg: "bg-gray-50",
  fieldFocus: "focus:border-gray-300",
  online: "bg-emerald-500",
  hover: "hover:bg-black/5",
  hoverSecondary: "hover:text-gray-600",
  error: "text-red-600",
  onBrand: "text-white",
  focusSurface: "focus:bg-white",
  focusHeading: "focus:text-gray-900",
} as const;
const LANG_KEY = "wasil_share_lang";
const POLL_MS = 6000;
/** Escalation SYSTEM row markers persisted by the chat engine (ar + en). */
const ESCALATION_MARKERS = ["تم تحويل المحادثة", "transferred to the team"];

/** IDs ≥8 chars — the widget session route validates visitorId min 8. */
function newId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    /* fall through */
  }
  return `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function getVisitorId(): string {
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
function loadSavedSession(publicId: string, visitorId: string): { conversationId: string; sessionToken: string } | null {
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

function saveSession(publicId: string, visitorId: string, conversationId: string, sessionToken: string): void {
  try {
    window.sessionStorage.setItem(SS_KEY, JSON.stringify({ publicId, visitorId, conversationId, sessionToken }));
  } catch {
    /* private mode — session lives in memory for this page view only */
  }
}

/**
 * Fetches the visitor-visible thread. Returns null on ANY failure (network,
 * HTTP status, malformed payload) — callers treat null as "skip silently".
 */
async function fetchThread(publicId: string, s: SessionInfo): Promise<ThreadResponse | null> {
  try {
    const res = await fetch(`/api/widget/${publicId}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ conversationId: s.conversationId, sessionToken: s.sessionToken }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    if (!Array.isArray(data.messages)) return null;
    return { status: data.status as string | undefined, handlingMode: data.handlingMode as string | undefined, messages: data.messages as ThreadMessage[] };
  } catch {
    return null;
  }
}

function isEscalationNotice(row: ThreadMessage): boolean {
  return row.senderType === "SYSTEM" && ESCALATION_MARKERS.some((marker) => row.content.includes(marker));
}

function rowToMsg(row: ThreadMessage): ChatMsg | null {
  const key = `srv-${row.id}`;
  switch (row.senderType) {
    case "VISITOR":
      return { key, role: "user", content: row.content };
    case "AI":
      // Hydrate the persisted CSAT mark so thumbs show as already-rated
      // after a reload instead of silently re-arming (double-rating bug).
      return {
        key,
        role: "assistant",
        content: row.content,
        serverId: row.id,
        rating: row.rating ?? undefined,
        note: row.ratingNote ?? undefined,
        noteSent: row.ratingNote ? true : undefined,
      };
    case "AGENT":
      return { key, role: "assistant", content: row.content, serverId: row.id, staff: true };
    case "SYSTEM":
      return { key, role: "system", content: row.content };
    default:
      return null;
  }
}

// ── Inline icons (no extra deps; mirrored via scaleX(-1) in RTL) ────────────

function SendIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      <path d="m22 2-7 20-4-9-9-4Z" />
      <path d="M22 2 11 13" />
    </svg>
  );
}

function ThumbIcon({ down, ...props }: React.SVGProps<SVGSVGElement> & { down?: boolean }) {
  // Lucide's standard thumbs — the previous hand-rolled paths were mangled
  // (mixed up/down geometry) and rendered as deformed blobs in the chat.
  return down ? <ThumbsDown {...props} /> : <ThumbsUp {...props} />;
}

function DownloadIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m7 10 5 5 5-5" />
      <path d="M12 15V3" />
    </svg>
  );
}

function UsersIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

/** Streaming-safe SSE reader: newline-delimited `data: {json}` frames. */
async function readSse(res: Response, onEvent: (ev: Record<string, unknown>) => void): Promise<void> {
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

export default function ChatClient({
  publicId,
  lang: initialLang,
  config,
}: {
  publicId: string;
  lang: "ar" | "en";
  config: SharePageConfig;
}) {
  const [lang, setLang] = useState<"ar" | "en">(initialLang);
  const rtl = lang === "ar";
  const strings = sharepage[lang].sharepage;
  const [messages, setMessages] = useState<ChatMsg[]>(() => [
    { key: "welcome", role: "assistant", content: config.welcomeMessage },
  ]);
  const [input, setInput] = useState("");
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [bootFailed, setBootFailed] = useState(false);
  const [bootNonce, setBootNonce] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [humanJoined, setHumanJoined] = useState(false);
  /** Server row ids already rendered — hydration seeds it, polls dedupe on it. */
  const seenIds = useRef<Set<string>>(new Set());
  const sendingRef = useRef(false);
  const hydratingRef = useRef(false);
  /** PERF-8: in-flight SSE fetch — aborted on unmount so the read loop stops
   *  draining battery/memory after the visitor leaves (server still drains). */
  const sendAbortRef = useRef<AbortController | null>(null);
  /** Hydration failed → the first successful poll re-fetches the full thread. */
  const needBackfill = useRef(false);

  // PERF-8: unmount mid-stream (visitor closes the page) aborts the SSE read
  // loop; the engine's disconnect handling settles usage server-side.
  useEffect(() => {
    return () => sendAbortRef.current?.abort();
  }, []);

  const assistantTint = useMemo(
    () => `color-mix(in srgb, ${config.color} 10%, #ffffff)`,
    [config.color],
  );
  const assistantBorder = useMemo(
    () => `color-mix(in srgb, ${config.color} 24%, #ffffff)`,
    [config.color],
  );

  // ── Language toggle (client-only; server painted initialLang) ──────────────
  const applyLang = useCallback((next: "ar" | "en") => {
    setLang(next);
    if (typeof document !== "undefined") {
      document.documentElement.lang = next;
      document.documentElement.dir = next === "ar" ? "rtl" : "ltr";
      // Persist into wasil_lang too — the cookie decides the server-painted
      // first render, so a repeat visitor's <html dir> matches their saved
      // choice before hydration instead of flipping post-paint.
      document.cookie = `wasil_lang=${next}; path=/; max-age=31536000; samesite=lax`;
    }
    try {
      window.localStorage.setItem(LANG_KEY, next);
    } catch {
      /* private mode — toggle stays in-memory */
    }
  }, []);

  // A previously chosen language wins over the cookie-derived default.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LANG_KEY);
      if ((saved === "ar" || saved === "en") && saved !== initialLang) applyLang(saved);
    } catch {
      /* private mode */
    }
  }, [initialLang, applyLang]);

  // ── Seen-id merge (hydration + polling share one path) ─────────────────────
  const mergeThread = useCallback((data: ThreadResponse, includeVisitor: boolean) => {
    const rows = Array.isArray(data.messages) ? data.messages : [];
    const fresh: ChatMsg[] = [];
    let staffReplied = false;
    let escalated = false;
    for (const row of rows) {
      if (!row || typeof row.id !== "string" || typeof row.content !== "string" || !row.content.trim()) continue;
      if (row.senderType === "VISITOR" && !includeVisitor) continue; // own turns render locally
      if (seenIds.current.has(row.id)) continue;
      seenIds.current.add(row.id);
      if (row.senderType === "AGENT") staffReplied = true;
      if (isEscalationNotice(row)) escalated = true;
      const mapped = rowToMsg(row);
      if (mapped) fresh.push(mapped);
    }
    if (fresh.length) setMessages((m) => [...m, ...fresh]);
    // Honest handoff signals only — never synthesized presence.
    if (staffReplied || escalated || data.handlingMode === "HUMAN") setHumanJoined(true);
  }, []);

  // ── Session boot: resume the saved capability pair, else start fresh ───────
  useEffect(() => {
    let cancelled = false;
    setBootFailed(false);
    (async () => {
      try {
        const visitorId = getVisitorId();
        const saved = loadSavedSession(publicId, visitorId);
        const res = await fetch(`/api/widget/${publicId}/session`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            saved ? { visitorId, conversationId: saved.conversationId, sessionToken: saved.sessionToken } : { visitorId },
          ),
        });
        if (!res.ok) throw new Error(`session HTTP ${res.status}`);
        const data = (await res.json()) as { conversationId?: unknown; sessionToken?: unknown };
        if (typeof data.conversationId !== "string" || typeof data.sessionToken !== "string") {
          throw new Error("session payload invalid");
        }
        const s: SessionInfo = {
          conversationId: data.conversationId,
          sessionToken: data.sessionToken,
          visitorId,
        };
        if (cancelled) return;
        saveSession(publicId, visitorId, s.conversationId, s.sessionToken);
        setSession(s);

        // Echo-verified resume → hydrate the persisted thread. A /messages
        // hiccup never blocks the chat: start empty silently and let the
        // first successful poll backfill instead.
        if (saved && s.conversationId === saved.conversationId && s.sessionToken === saved.sessionToken) {
          hydratingRef.current = true;
          const thread = await fetchThread(publicId, s);
          hydratingRef.current = false;
          if (cancelled) return;
          if (thread) mergeThread(thread, true);
          else needBackfill.current = true;
        }
      } catch {
        if (!cancelled) setBootFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      hydratingRef.current = false;
    };
  }, [publicId, bootNonce, mergeThread]);

  // ── Staff-reply polling: 6s, visible-tab only, dies after 2 failures ───────
  useEffect(() => {
    if (!session) return;
    let dead = false;
    let failures = 0;
    let timer: ReturnType<typeof setInterval> | null = null;
    const tick = async () => {
      if (dead) return;
      if (document.visibilityState !== "visible") return; // pause on hidden tabs
      if (hydratingRef.current || sendingRef.current) return; // SSE owns the thread meanwhile
      const data = await fetchThread(publicId, session);
      if (dead) return;
      if (!data) {
        failures += 1;
        if (failures >= 2) {
          dead = true;
          if (timer) clearInterval(timer);
        }
        return;
      }
      failures = 0;
      const includeVisitor = needBackfill.current; // degraded boot → full backfill once
      needBackfill.current = false;
      mergeThread(data, includeVisitor);
    };
    timer = setInterval(() => {
      void tick();
    }, POLL_MS);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      dead = true;
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [publicId, session, mergeThread]);

  // Stream-follow + jump-to-latest are owned by MessageScroller (ISSUE-044) —
  // the hand-rolled scrollTop-on-messages effect is gone.

  const rate = useCallback(
    async (msgKey: string, serverId: string, rating: "UP" | "DOWN") => {
      if (!session) return;
      // Optimistic mark; the POST is best-effort (a failed vote must never
      // disturb the conversation — the route's own errors stay silent too).
      setMessages((m) => m.map((x) => (x.key === msgKey ? { ...x, rating } : x)));
      try {
        await fetch(`/api/widget/${publicId}/rate`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            conversationId: session.conversationId,
            sessionToken: session.sessionToken,
            messageId: serverId,
            rating,
          }),
        });
      } catch {
        /* keep the optimistic mark */
      }
    },
    [publicId, session],
  );

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!session || sendingRef.current || !text) return;
      const userKey = newId();
      const aiKey = newId();
      setMessages((m) => [
        ...m,
        { key: userKey, role: "user", content: text },
        { key: aiKey, role: "assistant", content: "", pending: true },
      ]);
      setInput("");
      sendingRef.current = true;
      setSending(true);
      setError(null);
      let streamFailed = false;
      let streamCode: unknown = null;
      const controller = new AbortController();
      sendAbortRef.current = controller;
      try {
        const res = await fetch(`/api/widget/${publicId}/message`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            visitorId: session.visitorId,
            sessionToken: session.sessionToken,
            conversationId: session.conversationId,
            message: text,
          }),
        });
        if (!res.ok || !res.body) throw new Error(`message HTTP ${res.status}`);
        await readSse(res, (ev) => {
          if (ev.type === "meta" && typeof ev.conversationId === "string") {
            const conversationId = ev.conversationId;
            setSession((s) => {
              if (!s || s.conversationId === conversationId) return s;
              saveSession(publicId, s.visitorId, conversationId, s.sessionToken);
              return { ...s, conversationId };
            });
          } else if (ev.type === "delta" && typeof ev.text === "string" && ev.text) {
            const chunk = ev.text;
            setMessages((m) =>
              m.map((x) => (x.key === aiKey ? { ...x, content: x.content + chunk, pending: false } : x)),
            );
          } else if (ev.type === "done") {
            // The persisted AI row is already on screen — polls must skip it.
            if (typeof ev.messageId === "string") seenIds.current.add(ev.messageId);
            setMessages((m) =>
              m.map((x) =>
                x.key === aiKey
                  ? {
                      ...x,
                      pending: false,
                      serverId: typeof ev.messageId === "string" ? ev.messageId : x.serverId,
                    }
                  : x,
              ),
            );
          } else if (ev.type === "action" && ev.action === "escalated") {
            setHumanJoined(true); // live escalation notice — no polling wait
          } else if (ev.type === "error") {
            streamFailed = true;
            // R3 (FN-1): keep the frame's code — a paused agent, an exhausted
            // quota and a rate limit used to collapse into one generic line.
            streamCode = ev.code;
          }
        });
      } catch {
        streamFailed = true;
      } finally {
        if (sendAbortRef.current === controller) sendAbortRef.current = null;
      }
      // Settle the turn: drop an assistant bubble that never got content, and
      // surface a localized error when the stream failed outright.
      setMessages((m) => m.filter((x) => x.key !== aiKey || x.content.trim().length > 0));
      if (streamFailed) setError(sseErrorCopy(streamCode, lang) ?? strings.errorGeneric);
      sendingRef.current = false;
      setSending(false);
    },
    [publicId, session, lang, strings.errorGeneric],
  );

  // ── Transcript download (.txt, UTF-8 BOM, latin-digit ISO date) ────────────
  const downloadTranscript = useCallback(() => {
    if (messages.length === 0) return;
    const now = new Date();
    const p = (n: number) => String(n).padStart(2, "0"); // latin digits always
    const datePart = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
    const lines: string[] = [
      config.displayName,
      `${datePart} ${p(now.getHours())}:${p(now.getMinutes())}`,
      "",
      "────────────────────────",
      "",
    ];
    for (const m of messages) {
      if (m.pending && !m.content.trim()) continue;
      const who =
        m.role === "user" ? strings.transcriptMe : m.role === "system" ? strings.transcriptSystem : strings.transcriptAgent;
      lines.push(`${who}: ${m.content}`);
    }
    try {
      const blob = new Blob([`\uFEFF${lines.join("\n")}\n`], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `wasil-chat-${datePart}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      /* download is best-effort — never disturb the chat */
    }
  }, [messages, config.displayName, strings.transcriptMe, strings.transcriptAgent, strings.transcriptSystem]);

  const showSuggestions = messages.length === 1 && !sending; // welcome only
  const canDownload = messages.length > 0;

  return (
    <div dir={rtl ? "rtl" : "ltr"} className={`flex h-dvh flex-col ${CHROME.pageBg}`}>
      {/* Skip link — keyboard users land on the composer in one Tab (the page
          is otherwise a long scroller). Hidden until focused. */}
      <a
        href="#wasil-composer"
        className={`sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg ${CHROME.focusSurface} focus:px-3 focus:py-2 focus:text-sm focus:font-medium ${CHROME.focusHeading} focus:shadow`}
      >
        {strings.skipToChat}
      </a>
      {/* ── Header ── */}
      <header className="shrink-0 bg-white">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
          <div
            className="flex h-10 w-10 shrink-0 select-none items-center justify-center rounded-full text-base font-bold text-white"
            style={{ backgroundColor: config.color }}
            aria-hidden
          >
            {config.avatarInitial}
          </div>
          <div className="min-w-0 flex-1">
            <p className={`truncate text-sm font-semibold ${CHROME.heading}`}>{config.displayName}</p>
            <p className={`flex items-center gap-1.5 text-xs ${CHROME.placeholder}`}>
              <span className={`inline-block h-1.5 w-1.5 rounded-full ${CHROME.online}`} aria-hidden />
              {strings.onlineNow}
            </p>
          </div>
          {/* Header actions — 44px (h-11) touch targets, mobile-first */}
          <button
            type="button"
            onClick={downloadTranscript}
            disabled={!canDownload}
            aria-label={strings.saveTranscript}
            title={strings.saveTranscript}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${CHROME.muted} transition-colors ${CHROME.hover} hover:text-gray-700 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent`}
          >
            <DownloadIcon className="h-[18px] w-[18px]" />
            <span className="sr-only">{strings.saveTranscript}</span>
          </button>
          <button
            type="button"
            onClick={() => applyLang(rtl ? "en" : "ar")}
            aria-label={strings.langToggle}
            title={strings.langToggle}
            className={`flex h-11 min-w-11 shrink-0 items-center justify-center rounded-full px-2.5 text-xs font-semibold ${CHROME.secondary} transition-colors ${CHROME.hover} hover:text-gray-800`}
          >
            {rtl ? "English" : "العربية"}
          </button>
        </div>
        <div className="h-1 w-full" style={{ backgroundColor: config.color }} aria-hidden />
      </header>

      {/* ── Messages — MessageScroller owns follow + jump-to-latest ── */}
      <MessageScrollerProvider autoScroll defaultScrollPosition="end">
        <MessageScroller className="h-auto min-h-0 flex-1">
          <MessageScrollerViewport className="overscroll-contain">
            <MessageScrollerContent
              className="mx-auto flex w-full max-w-2xl flex-col gap-2 px-4 py-4"
              aria-label={config.displayName}
            >
              {messages.map((m) => (
                <MessageScrollerItem key={m.key} messageId={m.key}>
                {m.role === "user" ? (
                  <Bubble align="end" variant="outline" className="max-w-[85%] border-none shadow-none">
                    <BubbleContent
                      className="rounded-2xl px-4 py-2.5 text-sm leading-relaxed text-white"
                      style={{ backgroundColor: config.color }}
                    >
                      <div dir="auto" className="whitespace-pre-wrap break-words">{m.content}</div>
                    </BubbleContent>
                  </Bubble>
                ) : m.role === "system" ? (
                  <Marker className="justify-center">
                    <MarkerContent
                      dir="auto"
                      className={`w-fit max-w-full rounded-full ${CHROME.border} ${CHROME.surfaceTranslucent} px-3.5 py-1 text-center text-2xs leading-relaxed ${CHROME.muted}`}
                    >
                      {m.content}
                    </MarkerContent>
                  </Marker>
                ) : (
                  <div className="flex flex-col items-start">
                    <Bubble align="start" variant="outline" className="max-w-[85%] border-none shadow-none">
                      <BubbleContent
                        className={`rounded-2xl border px-4 py-2.5 text-sm leading-relaxed ${CHROME.heading}`}
                        style={{ backgroundColor: assistantTint, borderColor: assistantBorder }}
                      >
                        {m.pending && !m.content ? (
                          <>
                            <TypingDots color={config.color} />
                            <span className="sr-only">{strings.thinking}</span>
                          </>
                        ) : (
                          <div dir="auto" className="whitespace-pre-wrap break-words">{m.content}</div>
                        )}
                      </BubbleContent>
                    </Bubble>
                    {/* CSAT — per-message thumbs on persisted AI replies only
                        (never staff replies, mirroring the widget) */}
                    {m.serverId && !m.pending && !m.staff && (
                      <div className="mt-1 flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={strings.rateUp}
                          title={strings.rateUp}
                          disabled={!!m.rating}
                          aria-pressed={m.rating === "UP"}
                          onClick={() => rate(m.key, m.serverId!, "UP")}
                          className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors disabled:cursor-default sm:h-9 sm:w-9 ${
                            m.rating === "UP" ? CHROME.onBrand : `${CHROME.placeholder} ${CHROME.hover} ${CHROME.hoverSecondary}`
                          }`}
                          style={m.rating === "UP" ? { backgroundColor: config.color } : undefined}
                        >
                          <ThumbIcon className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={strings.rateDown}
                          title={strings.rateDown}
                          disabled={!!m.rating}
                          aria-pressed={m.rating === "DOWN"}
                          onClick={() => rate(m.key, m.serverId!, "DOWN")}
                          className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors disabled:cursor-default sm:h-9 sm:w-9 ${
                            m.rating === "DOWN" ? CHROME.onBrand : `${CHROME.placeholder} ${CHROME.hover} ${CHROME.hoverSecondary}`
                          }`}
                          style={m.rating === "DOWN" ? { backgroundColor: config.color } : undefined}
                        >
                          <ThumbIcon down className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
                </MessageScrollerItem>
              ))}

              {/* Prompt starters (Chatbase parity) — before the first user message */}
              {showSuggestions && config.suggestedPrompts.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-2">
                  {config.suggestedPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => send(p)}
                      className={`rounded-full ${CHROME.surface} px-3.5 py-2 text-start text-xs leading-relaxed ${CHROME.body} transition-colors ${CHROME.hover}`}
                      style={{ borderColor: assistantBorder }}
                      dir="auto"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton direction="end" className="size-11 sm:size-9" />
        </MessageScroller>
      </MessageScrollerProvider>

      {/* ── Composer ── */}
      <footer className="shrink-0 bg-white">
        <div className="mx-auto w-full max-w-2xl px-4">
          {bootFailed ? (
            <div className="flex flex-col items-center gap-2 py-4 text-center">
              <p className={`text-sm ${CHROME.muted}`}>{strings.sessionError}</p>
              <button
                type="button"
                onClick={() => setBootNonce((n) => n + 1)}
                className="rounded-full px-4 py-2 text-sm font-medium text-white"
                style={{ backgroundColor: config.color }}
              >
                {strings.retry}
              </button>
            </div>
          ) : (
            <>
              {/* Handoff banner — real server signals only (see mergeThread) */}
              {humanJoined && (
                <div role="status" className="px-1 pt-2">
                  <div
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs leading-relaxed ${CHROME.body}`}
                    style={{ borderColor: assistantBorder, backgroundColor: assistantTint }}
                  >
                    <UsersIcon className="h-4 w-4 shrink-0" style={{ color: config.color }} />
                    <span>{strings.humanJoined}</span>
                  </div>
                </div>
              )}
              {error && <p className={`px-1 pt-2 text-xs ${CHROME.error}`} role="alert">{error}</p>}
              <form
                className="flex items-end gap-2 py-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(input);
                }}
              >
                <textarea
                  id="wasil-composer"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void send(input);
                    }
                  }}
                  placeholder={strings.inputPlaceholder}
                  aria-label={strings.messageInputLabel}
                  rows={1}
                  maxLength={2000}
                  disabled={!session || sending}
                  // Focus ring picks up the agent's brand color through the
                  // ring-color custom property — always visible, never placeholder-only.
                  className={`max-h-28 min-h-11 flex-1 resize-none rounded-2xl ${CHROME.border} ${CHROME.fieldBg} px-4 py-2.5 text-base leading-relaxed ${CHROME.heading} outline-none transition-colors placeholder:text-gray-400 ${CHROME.fieldFocus} focus:ring-2 disabled:opacity-60`}
                  style={{ "--tw-ring-color": config.color } as React.CSSProperties}
                  dir="auto"
                />
                <button
                  type="submit"
                  aria-label={strings.send}
                  disabled={!session || sending || !input.trim()}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white transition-opacity disabled:opacity-40"
                  style={{ backgroundColor: config.color }}
                >
                  <SendIcon className="h-5 w-5" style={{ transform: rtl ? "scaleX(-1)" : undefined }} />
                </button>
              </form>
            </>
          )}
          {config.showBranding && (
            // F-18: gray-500 (was gray-400) meets AA contrast on the light page.
            // dir="auto": poweredBy is a localized mixed AR/Latin string — a
            // forced LTR base direction scrambled the Arabic run order.
            <p className={`pb-2 text-center text-2xs ${CHROME.muted}`} dir="auto">
              {strings.poweredBy}
            </p>
          )}
        </div>
      </footer>
    </div>
  );
}

function TypingDots({ color }: { color: string }) {
  // Uses the global .typing-dot animation (globals.css) so the shared
  // prefers-reduced-motion rule disables it — animate-bounce is NOT covered.
  return (
    <span className="flex items-center gap-1 py-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="typing-dot h-2 w-2 rounded-full" style={{ backgroundColor: color, opacity: 0.55 }} />
      ))}
    </span>
  );
}
