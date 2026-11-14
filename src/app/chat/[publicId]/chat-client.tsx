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

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sharepage } from "@/lib/i18n/dicts/sharepage";
import {
  fetchThread,
  getVisitorId,
  isEscalationNotice,
  LANG_KEY,
  loadSavedSession,
  newId,
  POLL_MS,
  readSse,
  rowToMsg,
  saveSession,
  sseErrorCopy,
} from "./chat-session";
import type { ChatMsg, SessionInfo, SharePageConfig, ThreadResponse } from "./chat-session";
import { CHROME } from "./chat-chrome";
import { ChatHeader } from "./chat-header";
import { ChatMessages } from "./chat-messages";
import { ChatComposer } from "./chat-composer";

// SharePageConfig lives with the session data types so the section components
// can type their config prop without importing this orchestrator — page.tsx
// keeps importing it from here unchanged.
export type { SharePageConfig } from "./chat-session";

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
                      // The done frame carries the persisted row's timestamp —
                      // streaming replies get the same clock as hydrated rows.
                      createdAt: typeof ev.createdAt === "string" ? ev.createdAt : x.createdAt,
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
      <ChatHeader
        config={config}
        strings={strings}
        rtl={rtl}
        onToggleLang={applyLang}
        onDownload={downloadTranscript}
        canDownload={canDownload}
      />
      <ChatMessages
        messages={messages}
        config={config}
        strings={strings}
        rtl={rtl}
        assistantTint={assistantTint}
        assistantBorder={assistantBorder}
        onRate={rate}
        onSend={send}
        showSuggestions={showSuggestions}
      />
      <ChatComposer
        config={config}
        strings={strings}
        session={session}
        sending={sending}
        input={input}
        setInput={setInput}
        onSend={send}
        error={error}
        humanJoined={humanJoined}
        bootFailed={bootFailed}
        onRetryBoot={() => setBootNonce((n) => n + 1)}
        assistantTint={assistantTint}
        assistantBorder={assistantBorder}
      />
    </div>
  );
}
