"use client";
// Animated hero chat mock — a looping customer ↔ AI conversation that shows
// knowledge-grounded answers (citation chip), a lead-capture moment, and a
// typing indicator. Direction-aware (RTL when Arabic) and reduced-motion safe.

import * as React from "react";
import { motion, useReducedMotion, type Transition } from "framer-motion";
import {
  BadgeCheck,
  BookOpen,
  CalendarCheck,
  MessageCircle,
  SendHorizontal,
  Sparkles,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

type Side = "customer" | "ai";

interface ScriptLine {
  from: Side;
  textKey: string;
  citeKey?: string;
  badgeKey?: string;
}

const SCRIPT: readonly ScriptLine[] = [
  { from: "customer", textKey: "landing.chatQ1" },
  { from: "ai", textKey: "landing.chatA1", citeKey: "landing.chatCite" },
  { from: "customer", textKey: "landing.chatQ2" },
  { from: "ai", textKey: "landing.chatA2", badgeKey: "landing.chatLeadBadge" },
] as const;

// Pause after the last message before the loop restarts (ms).
const LOOP_HOLD_MS = 5200;
// Fade-out duration applied to the last exchange before the loop clears
// (WAVE-F: the restart used to hard-cut to empty — a jarring pop).
const LOOP_FADE_MS = 300;
// Thinking pause before the next typing indicator appears (ms).
const THINK_MS = 650;
// How long the typing indicator shows per side (ms).
const TYPING_MS: Record<Side, number> = { customer: 1100, ai: 1600 };

const bubbleMotion: Transition = { duration: 0.32, ease: [0.22, 1, 0.36, 1] };

function Bubble({
  side,
  children,
  animate,
}: {
  side: Side;
  children: React.ReactNode;
  animate: boolean;
}) {
  const isCustomer = side === "customer";
  // Two branches, not a dynamic Comp: rendering a plain "div" still received
  // the motion-only props (initial/transition), which React forwarded to the
  // DOM as unknown attributes — "Received `false` for a non-boolean attribute
  // `initial`" console error on every static bubble (reduced-motion path, and
  // now the SSR opener since ISSUE-093 makes line 1 always static).
  const bubbleClass = cn(
    "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm",
    // Match the real surfaces: visitor (customer) sits at inline-start in a
    // neutral bubble; the agent/bot sits at inline-end in the brand color.
    isCustomer
      ? "self-start rounded-es-md border bg-card text-card-foreground"
      : "self-end rounded-ee-md bg-primary text-primary-foreground",
  );
  if (!animate) {
    return <div className={bubbleClass}>{children}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={bubbleMotion}
      className={bubbleClass}
    >
      {children}
    </motion.div>
  );
}

function TypingBubble({ side }: { side: Side }) {
  // No role here — the parent mock is one role="img" landmark; a nested
  // role="status" conflicted (role=img already hides children from the SR).
  // The typing state is decorative in the demo; nothing to announce.
  return (
    <div
      aria-hidden
      className={cn(
        "flex items-center gap-1.5 rounded-2xl border bg-card px-3.5 py-3 shadow-sm",
        side === "customer" ? "self-start rounded-es-md" : "self-end rounded-ee-md",
      )}
    >
      <span className="typing-dot size-1.5 rounded-full bg-muted-foreground" />
      <span className="typing-dot size-1.5 rounded-full bg-muted-foreground" />
      <span className="typing-dot size-1.5 rounded-full bg-muted-foreground" />
    </div>
  );
}

function FloatBadge({
  icon: Icon,
  label,
  className,
  delay,
  animate,
}: {
  icon: LucideIcon;
  label: string;
  className?: string;
  delay: number;
  animate: boolean;
}) {
  // Entrance only (opacity + scale, one-shot). The infinite y-float was
  // removed when the hero converged to ONE ambient moment — the scripted
  // chat demo (ISSUE-089); looping badges stacked 3 more concurrent loops.
  return (
    <motion.div
      initial={animate ? { opacity: 0, scale: 0.9 } : false}
      animate={animate ? { opacity: 1, scale: 1 } : undefined}
      transition={{ opacity: { duration: 0.4, delay }, scale: { duration: 0.4, delay } }}
      className={cn(
        "absolute z-10 flex items-center gap-2 rounded-xl border bg-card/95 px-3 py-2 text-xs font-bold text-card-foreground shadow-lg",
        className,
      )}
    >
      <Icon className="size-4 text-primary" />
      {label}
    </motion.div>
  );
}

export function HeroChat() {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const animate = !reduce;

  // visible=1: the opener (SCRIPT[0]) is on screen at FIRST PAINT. Starting
  // at 0 left a blank bubble area for THINK_MS + TYPING_MS before the opener
  // appeared — the card read as broken/empty on load. The progressive
  // cadence (typing → next line) therefore starts from line 2.
  const [visible, setVisible] = React.useState(1);
  const [typing, setTyping] = React.useState<Side | null>(null);
  // Loop-restart state machine: hold → fade the last exchange (~300ms) →
  // restart on line 1 (never empty). Reduced-motion users take the static
  // script path and never enter this state (WAVE-F).
  const [exiting, setExiting] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement | null>(null);

  // Reduced motion → show the full conversation statically, no timers.
  React.useEffect(() => {
    if (reduce) {
      setVisible(SCRIPT.length);
      setTyping(null);
    }
  }, [reduce]);

  React.useEffect(() => {
    if (reduce) return;
    if (visible >= SCRIPT.length) {
      if (!exiting) {
        const timer = setTimeout(() => setExiting(true), LOOP_HOLD_MS);
        return () => clearTimeout(timer);
      }
      // Fading — clear once the opacity transition has run its course.
      // Restart on line 1, never 0: a 0 reset would repaint the blank-card
      // state mid-loop (same bug as the first paint, see useState above).
      const timer = setTimeout(() => {
        setVisible(1);
        setExiting(false);
      }, LOOP_FADE_MS);
      return () => clearTimeout(timer);
    }
    const next = SCRIPT[visible]!;
    if (!typing) {
      const timer = setTimeout(() => setTyping(next.from), THINK_MS);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      setVisible((v) => v + 1);
      setTyping(null);
    }, TYPING_MS[next.from]);
    return () => clearTimeout(timer);
  }, [visible, typing, reduce, exiting]);

  // Keep the newest bubble in view — but only when the feed actually
  // overflows (WAVE-F: the old unconditional smooth scroll fought the page
  // scroll on short viewports where nothing needed scrolling).
  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollHeight <= el.clientHeight) return;
    el.scrollTo({ top: el.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [visible, typing, reduce]);

  const shown = SCRIPT.slice(0, visible);

  return (
    <div className="relative mx-auto w-full max-w-md px-3 py-4 lg:max-w-lg">
      {/* Ambient glow + offset card echoes (decorative depth stack). Absolute
          siblings painted BEFORE the card in DOM order, so the mock sits on
          top without z-index games; rotations mirror via the rtl: variant. */}
      <div
        aria-hidden
        className="absolute -inset-x-2 top-10 bottom-0 rounded-[2.5rem] bg-primary/10 blur-2xl"
      />
      <div
        aria-hidden
        className="absolute inset-x-3 top-4 bottom-4 -rotate-1 translate-y-3.5 rounded-2xl border bg-card/60 rtl:rotate-1"
      />
      <div
        aria-hidden
        className="absolute inset-x-3 top-4 bottom-4 rotate-1 translate-y-2 rounded-2xl border bg-card/85 rtl:-rotate-1"
      />

      {/* Floating channel badges — insets keep them inside this padded wrapper
          (the abs-pos containing block is the padding box), so they overlap
          the card edge without ever leaving the wrapper at 390px widths. */}
      <FloatBadge
        icon={MessageCircle}
        label={t("landing.floatWhatsapp")}
        className="-top-4 end-2 hidden sm:flex"
        delay={0.5}
        animate={animate}
      />
      <FloatBadge
        icon={UserPlus}
        label={t("landing.floatLead")}
        className="top-1/4 start-0 hidden lg:flex"
        delay={1.1}
        animate={animate}
      />
      <FloatBadge
        icon={CalendarCheck}
        label={t("landing.floatAppt")}
        className="-bottom-4 start-4 hidden sm:flex"
        delay={1.7}
        animate={animate}
      />

      <div
        aria-label={t("landing.chatAria")}
        role="img"
        className="relative overflow-hidden rounded-2xl border bg-card shadow-2xl"
      >
        {/* Chat header */}
        <div className="flex items-center gap-3 border-b bg-muted/40 px-4 py-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
            <Sparkles className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{t("landing.chatAgentName")}</p>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {/* Solid dot — the pulse loop was removed with the hero's other
                  ambient animations (ISSUE-089). */}
              <span className="size-2 rounded-full bg-success" aria-hidden />
              {t("landing.chatAgentStatus")}
            </p>
          </div>
          <span className="ms-auto rounded-full bg-secondary px-2.5 py-1 text-2xs font-bold text-secondary-foreground">
            {t("landing.chatAiChip")}
          </span>
        </div>

        {/* Messages */}
        <div
          ref={scrollRef}
          className="scroll-slim flex h-[min(340px,42dvh)] flex-col gap-2.5 overflow-y-auto p-4 transition-opacity duration-300 sm:h-[min(360px,44dvh)]"
          style={{ opacity: exiting ? 0 : undefined }}
        >
          {/* Bottom-anchored like a real chat feed: the mt-auto spacer eats the
              free space when the conversation is short (dead zone moves to the
              top). Unlike justify-end it collapses to 0 once content
              overflows, so earlier bubbles stay reachable while scrolling. */}
          <div aria-hidden className="mt-auto" />
          {shown.map((line, i) => (
            <React.Fragment key={`${line.textKey}-${i}`}>
              {/* The opener (i === 0) never takes the entrance animation: SSR
                  paints it at full opacity, so the card is alive from the very
                  first byte even before hydration — with `animate` on, the
                  framer-motion initial (opacity:0) inlined into the SSR HTML
                  left a blank card window (ISSUE-093 follow-up). */}
              <Bubble side={line.from} animate={animate && i > 0}>
                <span>{t(line.textKey)}</span>
                {line.citeKey ? (
                  <span className="mt-2 flex w-fit items-center gap-1 rounded-md bg-accent px-2 py-1 text-2xs font-semibold text-accent-foreground">
                    <BookOpen className="size-3" aria-hidden />
                    {t(line.citeKey)}
                  </span>
                ) : null}
              </Bubble>
              {line.badgeKey ? (
                <motion.span
                  initial={animate ? { opacity: 0, y: 8 } : false}
                  animate={animate ? { opacity: 1, y: 0 } : undefined}
                  transition={{ ...bubbleMotion, delay: 0.25 }}
                  className="self-center"
                >
                  <span className="flex items-center gap-1.5 rounded-full border border-success/20 bg-success/10 px-3 py-1 text-2xs font-bold text-success">
                    <BadgeCheck className="size-3.5" aria-hidden />
                    {t(line.badgeKey)}
                  </span>
                </motion.span>
              ) : null}
            </React.Fragment>
          ))}
          {typing ? <TypingBubble side={typing} /> : null}
        </div>

        {/* Mock composer (decorative) — a real readonly input gives the
            honest hover/selection affordance (I-beam cursor) instead of
            fake text; the container stays aria-hidden and the input stays
            out of the Tab order. */}
        <div className="border-t p-3" aria-hidden>
          <div className="flex items-center gap-2 rounded-full border bg-muted/40 ps-4 pe-1.5 py-1.5">
            <input
              type="text"
              readOnly
              value={t("landing.chatInputPh")}
              tabIndex={-1}
              className="min-w-0 flex-1 cursor-text truncate border-0 bg-transparent text-sm text-muted-foreground outline-none"
            />
            <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <SendHorizontal className="size-4 flip-rtl" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
