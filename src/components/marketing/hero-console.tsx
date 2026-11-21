"use client";

/* ── The Living Console (ISSUE-127) — the hero's one instrument ──────
   Replaces the 3-card chat stack. One precision frame: telemetry bar,
   bilingual transcript, streaming event ticker, session counters, and a
   WORKING input whose messages hit the real public-demo session API and
   stream the agent's real answers over SSE (same protocol public/widget.js
   speaks). The scripted exchange is disclosed next to the input
   (consoleNoteScript) so the scripted/live boundary is never in doubt.

   The hero film (ISSUE-127 P9): the scripted transcript loops as the
   page's ~8s product film — exchange 1 reveals at 0.6s, exchange 2 at
   2.0s, the settled pair holds ~5.5s, a 0.45s soft fade-out
   (.animate-script-out) clears the blocks, and the cycle restarts from
   the hidden state (cycle++ re-keys the blocks so animate-settle
   re-entrances). The loop runs ONLY while there are no live turns: the
   first real visitor message stops it permanently for the session — the
   script settles at both exchanges and never resets, because the
   transcript is now theirs (a reset under their message would read as
   data loss). The pause control freezes the film at the settled
   transcript; unpausing resumes the cycle on schedule (the pending
   reveal timers no-op; the next fade + reset arrive on cycle time).
   prefers-reduced-motion: no loop — the fully static settled transcript
   (both exchanges visible), as before.

   Motion law: this frame IS the page's single ambient moment (ISSUE-082).
   The film + ticker are pausable (WCAG 2.2.2 — the telemetry bar carries
   an explicit pause control) and fully static under
   prefers-reduced-motion. User-initiated sends are always live.
*/

import * as React from "react";
import { useReducedMotion } from "framer-motion";
import {
  BookOpen,
  Pause,
  Play,
  SendHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

/* Real webhook grammar (src/lib/types.ts WEBHOOK_EVENTS) + the session
   route's own status line. Code grammar, locale-invariant, dir=ltr. */
const TICKER_SCRIPT = [
  "webhook: lead.created · 200 OK",
  "webhook: appointment.created · 200 OK",
  "webhook: conversation.escalated · 200 OK",
  "session: visitor.connected · 200 OK",
] as const;

/* The public-demo agent's actual knowledge-source count (demo.ts seeds 7
   sources for agent1) — an honest telemetry readout, not a vanity number. */
const DEMO_SOURCE_COUNT = 7;

const TICKER_INTERVAL_MS = 3400;
const TICKER_VISIBLE = 3;
// Two-step settle: grounded answer first, then the lead-capture follow-up.
const SCRIPTED_REVEAL_MS = [600, 2000] as const;
// Hero-film cycle (ISSUE-127 P9): after exchange 2 lands at 2.0s, hold the
// settled pair, soft-fade the scripted blocks, then restart from the
// hidden state. 2.0s + 5.5s hold + 0.45s fade + 50ms fully-dark tail =
// one 8.0s cycle. SCRIPT_FADE_MS is coupled to the .animate-script-out
// duration in globals.css — keep them in lockstep.
const SCRIPT_HOLD_MS = 5500;
const SCRIPT_FADE_MS = 450;
const SCRIPT_RESET_TAIL_MS = 50;
const SCRIPT_CYCLE_MS =
  SCRIPTED_REVEAL_MS[1] + SCRIPT_HOLD_MS + SCRIPT_FADE_MS + SCRIPT_RESET_TAIL_MS;

/** One user-initiated exchange in the transcript. */
interface LiveTurn {
  id: number;
  q: string;
  qDir: "rtl" | "ltr";
  a: string;
  aDir: "rtl" | "ltr";
  cites: string[];
  live: true;
  done: boolean;
  failed?: boolean;
  /** Wall-clock stamp (HH:MM) captured at send — instrument grammar. */
  at: string;
}

/** Direction heuristic for streamed text (same rule as public/widget.js). */
function dirOf(text: string): "rtl" | "ltr" {
  const ar = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const la = (text.match(/[A-Za-z]/g) ?? []).length;
  return ar >= la ? "rtl" : "ltr";
}

function stamp(): string {
  try {
    return new Date().toLocaleTimeString("en-GB", { hour12: false });
  } catch {
    return "";
  }
}

/* ── Transcript primitives ──────────────────────────────────────────── */

function Tag({
  children,
  tone = "muted",
}: {
  children: React.ReactNode;
  tone?: "muted" | "live";
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-3xs font-bold",
        tone === "live"
          ? "bg-success/10 text-success"
          : "bg-muted text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

function CiteChip({ label }: { label: string }) {
  return (
    <span className="flex w-fit items-center gap-1 rounded-md bg-accent px-2 py-0.5 text-2xs font-semibold text-accent-foreground">
      <BookOpen className="size-3 shrink-0" aria-hidden />
      {label}
    </span>
  );
}

/** A question + grounded answer block — instrument row grammar: a mono
 *  tabular timestamp leads, then the tag, then the question; the answer
 *  carries an inline-start hairline rule (transcript, not chat-bubble). */
function Exchange({
  q,
  qDir,
  a,
  cites,
  tag,
  tagTone,
  time,
  live,
}: {
  q: string;
  qDir: "rtl" | "ltr";
  a: string;
  cites: string[];
  tag: string;
  tagTone?: "muted" | "live";
  time: string;
  live?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <p dir={qDir} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-foreground">
        <span
          dir="ltr"
          aria-hidden
          className="w-9 shrink-0 font-mono text-3xs tabular-nums tracking-wide text-muted-foreground/70"
        >
          {time}
        </span>
        <Tag tone={tagTone}>{tag}</Tag>
        <span className="min-w-0">{q}</span>
      </p>
      <div
        dir={dirOf(a)}
        className={cn(
          "ms-1 flex flex-col gap-1.5 border-s-2 border-primary/30 ps-3 text-sm leading-relaxed text-foreground/90",
        )}
      >
        <span className="min-w-0 break-words">
          {a}
          {live ? (
            <span aria-hidden className="ms-0.5 inline-block animate-pulse text-primary">
              ▍
            </span>
          ) : null}
        </span>
        {cites.length > 0 ? (
          <span className="flex flex-wrap gap-1.5">
            {cites.map((c, i) => (
              <CiteChip key={`${c}-${i}`} label={c} />
            ))}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/* ── The console ────────────────────────────────────────────────────── */

export function HeroConsole() {
  const { t, lang } = useI18n();
  const reduce = useReducedMotion();
  const animate = !reduce;
  const isAr = lang === "ar";

  // Locale-mirrored script (user mandate): the EN tree shows TWO English
  // exchanges, the AR tree TWO Arabic exchanges — first a grounded answer,
  // then the lead-capture follow-up (the console's "wow" capability), each
  // grounded in the same knowledge the live public-demo agent serves
  // (demo.ts), so the script previews answers "Try the live agent" will
  // really give.
  const script = isAr
    ? [
        {
          q: t("landing.consoleArQ"),
          qDir: "rtl" as const,
          a: t("landing.consoleArA"),
          cites: [t("landing.consoleArCite")],
          tag: t("landing.consoleTagAr"),
          time: "10:24",
        },
        {
          q: t("landing.consoleArQ2"),
          qDir: "rtl" as const,
          a: t("landing.consoleArA2"),
          cites: [],
          tag: t("landing.consoleTagAr"),
          time: "10:26",
        },
      ]
    : [
        {
          q: t("landing.consoleEnQ"),
          qDir: "ltr" as const,
          a: t("landing.consoleEnA"),
          cites: [t("landing.consoleEnCite")],
          tag: "EN",
          time: "10:26",
        },
        {
          q: t("landing.consoleEnQ2"),
          qDir: "ltr" as const,
          a: t("landing.consoleEnA2"),
          cites: [],
          tag: "EN",
          time: "10:28",
        },
      ];

  // Scripted reveal: 0 → hidden, 1 → grounded answer, 2 → + lead capture.
  // Always initialized to 0 — deterministic across SSR and hydration (no
  // matchMedia read in the render path); reduced motion settles to 2 via
  // the guard effect below. `cycle` counts hero-film replays and keys the
  // scripted blocks so each restart re-triggers the animate-settle
  // entrance; `fading` drives the soft fade-out that precedes the reset.
  const [scriptStep, setScriptStep] = React.useState(0);
  const [cycle, setCycle] = React.useState(0);
  const [fading, setFading] = React.useState(false);
  const [paused, setPaused] = React.useState(false);

  // Telemetry state — session-scoped, honest: counters tick only when the
  // frame actually renders a reply or streams an event.
  const [ticker, setTicker] = React.useState<{ line: string; at: string }[]>([]);
  const [replies, setReplies] = React.useState(0);
  const [events, setEvents] = React.useState(0);
  const [latency, setLatency] = React.useState<number | null>(null);

  // Live conversation state.
  const [turns, setTurns] = React.useState<LiveTurn[]>([]);
  const [draft, setDraft] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const turnSeq = React.useRef(0);
  const sessionRef = React.useRef<{ conversationId: string; sessionToken: string } | null>(null);
  const visitorRef = React.useRef<string | null>(null);
  const feedRef = React.useRef<HTMLDivElement | null>(null);

  const tickerTick = React.useRef(0);

  // The hero-film loop (ISSUE-127 P9) — one timeout schedule per cycle:
  // reveal the grounded answer (0.6s), the lead-capture follow-up (2.0s),
  // hold the settled pair, soft-fade both blocks out (0.45s), then reset
  // to the hidden state and bump `cycle` so the remounted blocks re-run
  // their animate-settle entrance. Runs ONLY while no live turn exists;
  // every dep change (pause, reduced-motion flip, first live turn, cycle
  // bump) clears the whole schedule — no timer can outlive its cycle.
  React.useEffect(() => {
    if (!animate || paused || turns.length > 0) return;
    const timers = SCRIPTED_REVEAL_MS.map((ms, i) =>
      window.setTimeout(() => {
        setScriptStep((s) => Math.max(s, i + 1));
        setReplies((r) => Math.min(r + 1, 2));
      }, ms),
    );
    timers.push(
      window.setTimeout(() => setFading(true), SCRIPTED_REVEAL_MS[1] + SCRIPT_HOLD_MS),
      window.setTimeout(() => {
        setFading(false);
        setScriptStep(0);
        setCycle((c) => c + 1);
      }, SCRIPT_CYCLE_MS),
    );
    return () => timers.forEach(clearTimeout);
  }, [animate, paused, turns.length, cycle]);

  // Settle guard — whenever the loop is INACTIVE, the scripted transcript
  // must present its settled two-exchange form, never a partial, faded, or
  // empty frame: (a) reduced motion — useReducedMotion() can resolve after
  // the first render, which would otherwise strand the always-0 initial
  // state empty with the loop disabled; (b) pause — the film freezes at
  // the settled transcript; (c) the first live turn — the script settles
  // for good above the visitor's message and never resets (the loop stays
  // stopped for the session). The replies bump keeps the counter honest
  // with the two exchanges the settle actually renders; the loop's Math.min
  // cap keeps replays from ever inflating it.
  React.useEffect(() => {
    if (animate && !paused && turns.length === 0) return;
    setScriptStep((s) => Math.max(s, 2));
    setReplies((r) => Math.max(r, 2));
    setFading(false);
  }, [animate, paused, turns.length]);

  // Ticker — the ambient loop. Explicitly pausable; static (3 pre-seeded
  // lines, no interval) under reduced motion or pause.
  React.useEffect(() => {
    const push = () => {
      const line = TICKER_SCRIPT[tickerTick.current % TICKER_SCRIPT.length]!;
      tickerTick.current += 1;
      setEvents((n) => n + 1);
      setTicker((list) => [...list, { line, at: stamp() }].slice(-TICKER_VISIBLE));
    };
    if (reduce || paused) {
      // Settled state for reduced-motion/paused visitors: seed once, no loop.
      setTicker((list) =>
        list.length > 0
          ? list
          : TICKER_SCRIPT.slice(0, TICKER_VISIBLE).map((line) => ({ line, at: stamp() })),
      );
      return;
    }
    push();
    const iv = window.setInterval(push, TICKER_INTERVAL_MS);
    return () => window.clearInterval(iv);
  }, [reduce, paused]);

  // Keep the newest transcript content in view (only when overflowing —
  // same guard the old chat mock used).
  React.useEffect(() => {
    const el = feedRef.current;
    if (!el || el.scrollHeight <= el.clientHeight) return;
    el.scrollTo({ top: el.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [turns, scriptStep, reduce]);

  function pushEvent(line: string): void {
    setEvents((n) => n + 1);
    setTicker((list) => [...list, { line, at: stamp() }].slice(-TICKER_VISIBLE));
  }

  async function ensureSession(): Promise<{ conversationId: string; sessionToken: string } | null> {
    if (sessionRef.current) return sessionRef.current;
    if (!visitorRef.current) {
      visitorRef.current = `hero-${Math.random().toString(36).slice(2, 12)}`;
    }
    try {
      const res = await fetch("/api/widget/public-demo/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ visitorId: visitorRef.current }),
      });
      if (!res.ok) return null;
      const s = (await res.json()) as { conversationId?: string; sessionToken?: string };
      if (!s.conversationId || !s.sessionToken) return null;
      sessionRef.current = { conversationId: s.conversationId, sessionToken: s.sessionToken };
      return sessionRef.current;
    } catch {
      return null;
    }
  }

  async function ask(text: string): Promise<void> {
    const s = await ensureSession();
    const id = ++turnSeq.current;
    const qDir = dirOf(text);
    const at = stamp().slice(0, 5);
    setTurns((list) => [...list, { id, q: text, qDir, a: "", aDir: "ltr", cites: [], live: true, done: false, at }]);
    if (!s) {
      setTurns((list) => list.map((x) => (x.id === id ? { ...x, a: t("landing.consoleErr"), aDir: dirOf(t("landing.consoleErr")), done: true, failed: true } : x)));
      return;
    }
    const t0 = performance.now();
    let first = true;
    try {
      const res = await fetch("/api/widget/public-demo/message", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ visitorId: visitorRef.current, sessionToken: s.sessionToken, conversationId: s.conversationId, message: text }),
      });
      if (!res.ok || !res.body) throw new Error("http");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      const pump = (): Promise<void> =>
        reader.read().then((r) => {
          if (r.done) return undefined;
          buf += decoder.decode(r.value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const raw of lines) {
            const line = raw.trim();
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            let ev: {
              type?: string;
              text?: string;
              conversationId?: string;
              sources?: unknown;
            };
            try {
              ev = JSON.parse(payload);
            } catch {
              continue;
            }
            if (ev.type === "meta") {
              if (ev.conversationId && sessionRef.current) sessionRef.current.conversationId = ev.conversationId;
              const cites = Array.isArray(ev.sources)
                ? ev.sources.map((c) => (typeof c === "object" && c !== null && "title" in c ? String((c as { title: unknown }).title) : null)).filter((c): c is string => typeof c === "string")
                : [];
              setTurns((list) => list.map((x) => (x.id === id ? { ...x, cites } : x)));
            } else if (ev.type === "delta") {
              if (first) {
                first = false;
                setLatency(Math.round(performance.now() - t0));
              }
              const chunk = ev.text ?? "";
              setTurns((list) => list.map((x) => (x.id === id ? { ...x, a: x.a + chunk, aDir: dirOf(x.a + chunk) } : x)));
            } else if (ev.type === "done") {
              setTurns((list) => list.map((x) => (x.id === id ? { ...x, done: true } : x)));
            } else if (ev.type === "error") {
              throw new Error("sse");
            }
          }
          return pump();
        });
      await pump();
      setReplies((r) => r + 1);
      pushEvent("sse: message.delta → done · 200 OK");
    } catch {
      const msg = t("landing.consoleErr");
      setTurns((list) => list.map((x) => (x.id === id && !x.done ? { ...x, a: x.a || msg, aDir: dirOf(x.a || msg), done: true, failed: !x.a } : x)));
    }
  }

  function onSubmit(e: React.FormEvent): void {
    e.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    setBusy(true);
    ask(text).finally(() => setBusy(false));
  }

  return (
    <div className="instrument relative w-full">
      {/* Corner registration ticks — decorative viewfinder brackets. */}
      <div aria-hidden className="instrument-ticks pointer-events-none absolute inset-0 z-10" />

      {/* ── Telemetry bar ── */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b bg-muted/40 px-4 py-2.5">
        <span className="flex items-center gap-1.5 text-2xs font-bold text-foreground">
          <span aria-hidden className="relative flex size-1.5">
            <span className={cn("size-1.5 rounded-full", paused ? "bg-muted-foreground" : "bg-success")} />
          </span>
          {t("landing.consoleLiveLabel")}
        </span>
        <span dir="ltr" className="telemetry flex items-center gap-2 text-muted-foreground">
          <span>
            LAT {latency === null ? "—" : `${latency}ms`}
          </span>
          <span aria-hidden className="text-border">|</span>
          <span>SRC {String(DEMO_SOURCE_COUNT).padStart(2, "0")}</span>
          <span aria-hidden className="text-border">|</span>
          {/* The serving language mirrors the locale's transcript (EN tree
              serves EN, AR tree serves AR) — the bilingual capability is
              claimed by the copy, not by this readout. */}
          <span>LANG {isAr ? "AR" : "EN"}</span>
        </span>
        <button
          type="button"
          aria-pressed={paused}
          aria-label={paused ? t("landing.consolePlayA11y") : t("landing.consolePauseA11y")}
          onClick={() => setPaused((p) => !p)}
          className="ms-auto flex size-7 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {paused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
        </button>
      </div>

      {/* ── Transcript ── sized to the two-exchange locale script + one
          live turn before scrolling. */}
      <div
        ref={feedRef}
        className="scroll-slim flex h-[248px] flex-col gap-5 overflow-y-auto px-4 py-4 sm:h-[272px]"
        aria-live={turns.length > 0 ? "polite" : "off"}
        aria-busy={busy}
      >
        {/* Scripted film blocks — the wrapper carries the loop's fade-out
            class (opacity only: the fixed-height frame never shifts) and
            preserves the transcript's gap-5 rhythm; the cycle-suffixed
            keys remount the blocks on every replay so the animate-settle
            entrance re-runs. The region stays aria-live="off" until the
            visitor's own turns need announcements — the looping film is
            ambient repetition, not news, and must not spam AT users
            (WCAG 2.2.2 spirit; the content itself stays readable in the
            DOM either way). */}
        <div className={cn("flex flex-col gap-5", fading && "animate-script-out")}>
          {script.map((ex, i) =>
            scriptStep >= i + 1 ? (
              <div
                key={`${ex.time}-c${cycle}`}
                className={cn(animate && !paused && "animate-settle")}
                style={animate && !paused && i > 0 ? { animationDelay: "0.12s" } : undefined}
              >
                <Exchange
                  q={ex.q}
                  qDir={ex.qDir}
                  a={ex.a}
                  cites={ex.cites}
                  tag={ex.tag}
                  time={ex.time}
                />
              </div>
            ) : null,
          )}
        </div>
        {turns.map((turn) => (
          <Exchange
            key={turn.id}
            q={turn.q}
            qDir={turn.qDir}
            a={turn.a}
            cites={turn.cites}
            tag={turn.failed ? t("landing.consoleTagYou") : t("landing.consoleLiveChip")}
            tagTone={turn.failed ? "muted" : "live"}
            time={turn.at}
            live={!turn.done}
          />
        ))}
      </div>

      {/* ── Ticker + counters — one instrument grid: every zone shares the
          frame's px-4 inset; counters get their own hairline baseline row
          (never crowding the ticker lines). ── */}
      <div className="border-t bg-muted/30 px-4 py-2">
        <div dir="ltr" aria-hidden className="flex min-w-0 flex-col gap-0.5 font-mono text-3xs leading-4 text-muted-foreground">
          {ticker.map((e, i) => (
            <p key={`${e.line}-${i}`} className={cn("flex items-baseline gap-2 truncate", i === ticker.length - 1 && "animate-ticker-in")}>
              <span className={cn("shrink-0", i === ticker.length - 1 ? "text-primary" : "text-muted-foreground/50")}>▸</span>
              <span className="truncate">{e.line}</span>
              <span className="ms-auto shrink-0 pe-2 tabular-nums text-muted-foreground/50">{e.at}</span>
            </p>
          ))}
        </div>
        <div aria-hidden className="mt-1.5 flex items-baseline gap-3 border-t border-border/50 pt-1.5 text-2xs text-muted-foreground">
          <span className="flex items-baseline gap-1.5">
            <span className="font-mono text-sm font-bold tabular-nums text-foreground">{String(replies).padStart(2, "0")}</span>
            {t("landing.consoleCountReplies")}
          </span>
          <span aria-hidden className="text-border">·</span>
          <span className="flex items-baseline gap-1.5">
            <span className="font-mono text-sm font-bold tabular-nums text-foreground">{String(events).padStart(2, "0")}</span>
            {t("landing.consoleCountEvents")}
          </span>
        </div>
      </div>

      {/* ── Working input ── same px-4 grid as every other zone; squared
          corners (rounded-md) to match the instrument frame's language. */}
      <div className="border-t px-4 py-3">
        {/* pe reserve on mobile: the floating demo launcher (60px + 20px
            inset) is pointer-active — this guarantees the send control can
            never end up underneath it. */}
        <form onSubmit={onSubmit} className="flex items-center gap-2 pe-[80px] sm:pe-0">
          <label htmlFor="hero-console-ask" className="sr-only">
            {t("landing.consoleAskPh")}
          </label>
          <input
            id="hero-console-ask"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t("landing.consoleAskPh")}
            maxLength={500}
            autoComplete="off"
            dir="auto"
            className="h-11 min-w-0 flex-1 rounded-md border bg-background px-3.5 text-sm text-foreground shadow-sm transition placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
          <button
            type="submit"
            disabled={busy || draft.trim().length === 0}
            aria-label={t("landing.consoleAskSend")}
            className="flex size-11 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-sm transition hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-35 disabled:saturate-50"
          >
            <SendHorizontal className="size-4 flip-rtl" aria-hidden />
          </button>
        </form>
        <p className="mt-2.5 px-0.5 pb-0.5 text-3xs text-muted-foreground">{t("landing.consoleNoteScript")}</p>
      </div>
    </div>
  );
}
