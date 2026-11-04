"use client";

// Public agent share page — standalone chat client (Task 4-c).
// Reuses the SAME public widget API as the embedded website widget (same
// origin, no auth): session → message (SSE) → rate. Self-contained by design:
// strings arrive as props from the server page (the I18nProvider lives inside
// the dashboard shell only), and there is deliberately NO link back to the
// dashboard — a visitor must only ever see the agent's brand.

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface SharePageConfig {
  displayName: string;
  avatarInitial: string;
  welcomeMessage: string;
  /** Validated hex color (server-side) — used for header bar, bubbles, buttons. */
  color: string;
  suggestedPrompts: string[];
  showBranding: boolean;
}

export interface SharePageStrings {
  inputPlaceholder: string;
  send: string;
  thinking: string;
  errorGeneric: string;
  sessionError: string;
  retry: string;
  rateUp: string;
  rateDown: string;
  onlineNow: string;
  poweredBy: string;
}

interface ChatMsg {
  /** Client-local identity (also the React key). */
  key: string;
  role: "user" | "assistant";
  content: string;
  /** Streaming placeholder until the first delta arrives. */
  pending?: boolean;
  /** Persisted AI message id (SSE "done") — unlocks CSAT for this reply. */
  serverId?: string;
  rating?: "UP" | "DOWN";
}

interface SessionInfo {
  conversationId: string;
  sessionToken: string;
  visitorId: string;
}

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
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      {down ? <path d="M17 14V2" /> : <path d="M7 10v12" />}
      {down ? (
        <path d="M15 18h-3.4a2 2 0 0 0-1.9 1.4L8 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.8L11 2a3 3 0 0 1 4 3v5h4.2a2 2 0 0 1 2 2.2l-1 6a2 2 0 0 1-2 1.8Z" />
      ) : (
        <path d="M9 6h3.4a2 2 0 0 0 1.9-1.4L16 2h4a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.8L13 22a3 3 0 0 1-4-3v-5H4.8A2 2 0 0 1 2.8 11.8l1-6A2 2 0 0 1 5.8 4Z" />
      )}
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
  dir,
  config,
  strings,
}: {
  publicId: string;
  dir: "rtl" | "ltr";
  config: SharePageConfig;
  strings: SharePageStrings;
}) {
  const rtl = dir === "rtl";
  const [messages, setMessages] = useState<ChatMsg[]>(() => [
    { key: "welcome", role: "assistant", content: config.welcomeMessage },
  ]);
  const [input, setInput] = useState("");
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [bootFailed, setBootFailed] = useState(false);
  const [bootNonce, setBootNonce] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const assistantTint = useMemo(
    () => `color-mix(in srgb, ${config.color} 10%, #ffffff)`,
    [config.color],
  );
  const assistantBorder = useMemo(
    () => `color-mix(in srgb, ${config.color} 24%, #ffffff)`,
    [config.color],
  );

  // ── Session boot (capability pair: conversationId + sessionToken) ──
  useEffect(() => {
    let cancelled = false;
    setBootFailed(false);
    (async () => {
      try {
        const visitorId = getVisitorId();
        const res = await fetch(`/api/widget/${publicId}/session`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ visitorId }),
        });
        if (!res.ok) throw new Error(`session HTTP ${res.status}`);
        const data = (await res.json()) as { conversationId?: unknown; sessionToken?: unknown };
        if (typeof data.conversationId !== "string" || typeof data.sessionToken !== "string") {
          throw new Error("session payload invalid");
        }
        if (!cancelled) setSession({ conversationId: data.conversationId, sessionToken: data.sessionToken, visitorId });
      } catch {
        if (!cancelled) setBootFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [publicId, bootNonce]);

  // Keep the newest message in view (container-scoped, never the whole page).
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending]);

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
      if (!session || sending || !text) return;
      const userKey = newId();
      const aiKey = newId();
      setMessages((m) => [
        ...m,
        { key: userKey, role: "user", content: text },
        { key: aiKey, role: "assistant", content: "", pending: true },
      ]);
      setInput("");
      setSending(true);
      setError(null);
      let streamFailed = false;
      try {
        const res = await fetch(`/api/widget/${publicId}/message`, {
          method: "POST",
          headers: { "content-type": "application/json" },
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
            setSession((s) => (s && s.conversationId !== conversationId ? { ...s, conversationId } : s));
          } else if (ev.type === "delta" && typeof ev.text === "string" && ev.text) {
            const chunk = ev.text;
            setMessages((m) =>
              m.map((x) => (x.key === aiKey ? { ...x, content: x.content + chunk, pending: false } : x)),
            );
          } else if (ev.type === "done") {
            const messageId = typeof ev.messageId === "string" ? ev.messageId : undefined;
            setMessages((m) =>
              m.map((x) =>
                x.key === aiKey ? { ...x, pending: false, serverId: messageId ?? x.serverId } : x,
              ),
            );
          } else if (ev.type === "error") {
            streamFailed = true;
          }
        });
      } catch {
        streamFailed = true;
      }
      // Settle the turn: drop an assistant bubble that never got content, and
      // surface a localized error when the stream failed outright.
      setMessages((m) => m.filter((x) => x.key !== aiKey || x.content.trim().length > 0));
      if (streamFailed) setError(strings.errorGeneric);
      setSending(false);
    },
    [publicId, session, sending, strings.errorGeneric],
  );

  const showSuggestions = messages.length === 1 && !sending; // welcome only

  return (
    <div dir={dir} className="flex h-dvh flex-col bg-[#f6f7f8]">
      {/* ── Header ── */}
      <header className="shrink-0 bg-white">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 py-3">
          <div
            className="flex h-10 w-10 shrink-0 select-none items-center justify-center rounded-full text-base font-bold text-white"
            style={{ backgroundColor: config.color }}
            aria-hidden
          >
            {config.avatarInitial}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-gray-900">{config.displayName}</p>
            <p className="flex items-center gap-1.5 text-xs text-gray-400">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
              {strings.onlineNow}
            </p>
          </div>
        </div>
        <div className="h-1 w-full" style={{ backgroundColor: config.color }} aria-hidden />
      </header>

      {/* ── Messages ── */}
      <main ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div role="log" aria-live="polite" aria-label={config.displayName} className="mx-auto flex w-full max-w-2xl flex-col gap-2 px-4 py-4">
          {messages.map((m) =>
            m.role === "user" ? (
              <div key={m.key} className="flex flex-col items-end">
                <div
                  className="max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed text-white"
                  style={{ backgroundColor: config.color }}
                >
                  <div dir="auto" className="whitespace-pre-wrap break-words">{m.content}</div>
                </div>
              </div>
            ) : (
              <div key={m.key} className="flex flex-col items-start">
                <div
                  className="max-w-[85%] rounded-2xl border px-4 py-2.5 text-sm leading-relaxed text-gray-900"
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
                </div>
                {/* CSAT — per-message thumbs on persisted AI replies only */}
                {m.serverId && !m.pending && (
                  <div className="mt-1 flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={strings.rateUp}
                      title={strings.rateUp}
                      disabled={!!m.rating}
                      onClick={() => rate(m.key, m.serverId!, "UP")}
                      className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors disabled:cursor-default ${
                        m.rating === "UP" ? "text-white" : "text-gray-400 hover:bg-black/5 hover:text-gray-600"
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
                      onClick={() => rate(m.key, m.serverId!, "DOWN")}
                      className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors disabled:cursor-default ${
                        m.rating === "DOWN" ? "text-white" : "text-gray-400 hover:bg-black/5 hover:text-gray-600"
                      }`}
                      style={m.rating === "DOWN" ? { backgroundColor: config.color } : undefined}
                    >
                      <ThumbIcon down className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ),
          )}

          {/* Prompt starters (Chatbase parity) — before the first user message */}
          {showSuggestions && config.suggestedPrompts.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-2">
              {config.suggestedPrompts.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => send(p)}
                  className="rounded-full border bg-white px-3.5 py-2 text-start text-xs leading-relaxed text-gray-700 transition-colors hover:bg-black/5"
                  style={{ borderColor: assistantBorder }}
                  dir="auto"
                >
                  {p}
                </button>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* ── Composer ── */}
      <footer className="shrink-0 bg-white">
        <div className="mx-auto w-full max-w-2xl px-4">
          {bootFailed ? (
            <div className="flex flex-col items-center gap-2 py-4 text-center">
              <p className="text-sm text-gray-500">{strings.sessionError}</p>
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
              {error && <p className="px-1 pt-2 text-xs text-red-600">{error}</p>}
              <form
                className="flex items-end gap-2 py-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(input);
                }}
              >
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void send(input);
                    }
                  }}
                  placeholder={strings.inputPlaceholder}
                  rows={1}
                  maxLength={2000}
                  disabled={!session || sending}
                  className="max-h-28 min-h-11 flex-1 resize-none rounded-2xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-base leading-relaxed text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:border-gray-300 disabled:opacity-60"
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
            <p className="pb-2 text-center text-[11px] text-gray-400" dir="ltr">
              {strings.poweredBy}
            </p>
          )}
        </div>
      </footer>
    </div>
  );
}

function TypingDots({ color }: { color: string }) {
  return (
    <span className="flex items-center gap-1 py-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-2 w-2 animate-bounce rounded-full"
          style={{ backgroundColor: color, opacity: 0.55, animationDelay: `${i * 150}ms` }}
        />
      ))}
    </span>
  );
}
