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
  CheckCheck,
  Lock,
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
  /** Optional mock timestamp rendered under the bubble (chat-app grammar). */
  timeKey?: string;
}

const SCRIPT: readonly ScriptLine[] = [
  { from: "customer", textKey: "landing.chatQ1", timeKey: "landing.heroTimeA" },
  { from: "ai", textKey: "landing.chatA1", citeKey: "landing.chatCite" },
  { from: "customer", textKey: "landing.chatQ2", timeKey: "landing.heroTimeB" },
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
    // QA S2: 85% clipped the AI replies' last line into a 3rd/4th wrap and
    // starved the feed of headroom — 90% fits the full scripted copy in the
    // same two lines, so no bubble ever gets its lines cut by the feed edge.
    "relative max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm",
    // Match the real surfaces: visitor (customer) sits at inline-start in a
    // neutral bubble; the agent/bot sits at inline-end in the brand color.
    isCustomer
      ? "self-start rounded-es-md border bg-card text-card-foreground"
      : "self-end rounded-ee-md bg-primary text-primary-foreground",
  );
  // Chat tail — a rotated square at the bubble's bottom-inline corner
  // (craft pass: real tails instead of the flat stub corner). The customer
  // tail carries the border on its two outward faces; the AI tail is a solid
  // brand fill. -bottom-[5px] lands inside the feed's 10px gap.
  const tail = (
    <span
      aria-hidden
      className={cn(
        "absolute -bottom-[5px] size-2.5 rotate-45 rounded-[2px]",
        isCustomer ? "start-3 border-b border-s bg-card" : "end-3 bg-primary",
      )}
    />
  );
  if (!animate) {
    return (
      <div className={bubbleClass}>
        {children}
        {tail}
      </div>
    );
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={bubbleMotion}
      className={bubbleClass}
    >
      {children}
      {tail}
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

  // visible=2: the opener exchange (SCRIPT[0..1] — customer question + AI
  // answer) is on screen at FIRST PAINT, and the loop restarts back on 2.
  // Starting at 1 left one lonely bubble bottom-anchored in a ~340px feed
  // for THINK_MS + TYPING_MS — the card read as broken/empty on load (VLM
  // review, ISSUE-108). The progressive cadence (typing → next line)
  // therefore starts from line 3.
  const [visible, setVisible] = React.useState(2);
  const [typing, setTyping] = React.useState<Side | null>(null);
  // Loop-restart state machine: hold → fade the last exchange (~300ms) →
  // restart on the opener exchange (never empty). Reduced-motion users take
  // the static script path and never enter this state (WAVE-F).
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
      // Restart on the opener EXCHANGE (line 2), never 0: a 0 reset would
      // repaint the blank-card state mid-loop (same bug as the first
      // paint, see useState above).
      const timer = setTimeout(() => {
        setVisible(2);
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
    <div className="relative mx-auto w-full max-w-md lg:max-w-lg">
      {/* Ambient glow behind the whole stack (decorative). */}
      <div
        aria-hidden
        className="absolute -inset-x-2 top-16 bottom-4 rounded-[2.5rem] bg-primary/10 blur-2xl"
      />
      {/* Echo 1 — WhatsApp thread, in flow ABOVE the main card (ISSUE-108
          D36a, showcase layering geometry after two VLM rounds: absolute
          same-footprint echoes were invisible; absolute peeking corners
          read accidental). The overlap is deliberate and content-safe: the
          main card's -mt-8 rise only ever covers this card's reserved
          bottom padding (pb-12, see the QA S2 note below), so the channel
          header and both bubbles stay fully legible. Rotations mirror via
          the rtl: variant; aria-hidden: decorative depth — the role="img"
          chat mock carries the a11y story. */}
      <div
        aria-hidden
        className="relative z-0 w-[88%] -rotate-2 overflow-hidden rounded-2xl border bg-card/70 shadow-md rtl:rotate-2"
      >
        <div className="flex items-center gap-2 border-b bg-primary/10 px-3 py-2">
          <MessageCircle className="size-3.5 shrink-0 text-primary" />
          <p className="truncate text-xs font-bold">{t("landing.floatWhatsapp")}</p>
          {/* Sandbox channel — a muted pulse dot, NOT the success green that
              read as "connected" (honesty law: WhatsApp awaits Meta approval). */}
          <span className="ms-auto size-1.5 shrink-0 rounded-full bg-muted-foreground/60" />
        </div>
        {/* QA S2 — back-card bleed: the main card's -mt-8 rise covers 32px;
            pb-9 reserved 36px, a 4px sliver the front card's shadow visually
            ate (the echo body read as "bleeding under"). pb-12 reserves 48px
            → a deliberate 16px gap between the echo's last bubble and the
            card that rises over it. */}
        <div className="flex flex-col gap-1.5 p-3 pb-12">
          <p className="w-fit max-w-[80%] rounded-xl rounded-es-sm bg-muted px-2.5 py-1.5 text-xs leading-relaxed">
            {t("landing.heroEchoWaQ")}
            {/* WhatsApp read-receipt grammar — the customer's message shows
                the delivered double-check (muted gray, WhatsApp-style; NEVER
                on the website card where it would be a false affordance). */}
            <CheckCheck className="ms-1 inline size-3 text-muted-foreground" aria-hidden />
          </p>
          <p className="ms-auto w-fit max-w-[80%] rounded-xl rounded-ee-sm bg-primary/15 px-2.5 py-1.5 text-xs leading-relaxed">
            {t("landing.heroEchoWaA")}
          </p>
        </div>
      </div>

      {/* Main chat card — rises over the WhatsApp echo's reserved band. */}
      <div
        aria-label={t("landing.chatAria")}
        role="img"
        className="relative z-10 -mt-8 overflow-hidden rounded-2xl border bg-card shadow-2xl"
      >
        {/* Browser chrome (craft pass) — window dots + a locked URL pill
            frame the mock as "on YOUR website", the context the card was
            missing. Decorative (aria-hidden); the pill is a Latin run
            (dir=ltr) inside RTL. */}
        <div aria-hidden className="flex items-center gap-1.5 border-b bg-muted/40 px-4 py-2">
          <span className="flex shrink-0 items-center gap-1">
            <span className="size-2 rounded-full bg-border" />
            <span className="size-2 rounded-full bg-border" />
            <span className="size-2 rounded-full bg-border" />
          </span>
          <span className="w-[22px] shrink-0" />
          <span
            dir="ltr"
            className="mx-auto flex items-center gap-1 rounded-full border bg-card px-2.5 py-0.5 text-2xs text-muted-foreground"
          >
            <Lock className="size-2.5 shrink-0" />
            {t("landing.heroUrlPill")}
          </span>
          <span className="w-[22px] shrink-0" />
        </div>

        {/* Chat header */}
        <div className="flex items-center gap-3 border-b bg-muted/40 px-4 py-3">
          {/* Agent avatar — ring + a success online dot with a card-colored
              cutout (craft pass). */}
          <span className="relative flex size-10 shrink-0">
            <span className="flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm ring-2 ring-primary/20">
              <Sparkles className="size-5" />
            </span>
            <span className="absolute -bottom-0.5 -end-0.5 flex size-3.5 items-center justify-center rounded-full bg-card">
              <span className="size-2 rounded-full bg-success" />
            </span>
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
          <span className="ms-auto rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-secondary-foreground">
            {t("landing.chatAiChip")}
          </span>
        </div>

        {/* Messages */}
        {/* QA S2 — the feed is sized to hold the FULL script (4 bubbles +
            citation chip + lead badge) without scrolling on sm+, so the
            bottom-anchored scroll can never slice a fractional line at the
            top edge (the "teal bubble top line cut" / "green bubble starts
            mid-sentence" defect). The 58dvh cap still yields to genuinely
            short viewports, where real scrolling — not a fixed clip — takes
            over. */}
        <div
          ref={scrollRef}
          className="scroll-slim flex h-[min(296px,42dvh)] flex-col gap-2.5 overflow-y-auto px-4 pt-4 pb-5 transition-opacity duration-300 sm:h-[min(440px,58dvh)]"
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
                  <span className="mt-2 flex w-fit items-center gap-1 rounded-md bg-accent px-2 py-1 text-xs font-semibold text-accent-foreground">
                    <BookOpen className="size-3" aria-hidden />
                    {t(line.citeKey)}
                  </span>
                ) : null}
              </Bubble>
              {/* Mock timestamp — chat-app grammar under the bubble (craft
                  pass); static text, mounts with its line. */}
              {line.timeKey ? (
                <span
                  className={cn(
                    "text-3xs tabular-nums text-muted-foreground",
                    line.from === "customer" ? "self-start" : "self-end",
                  )}
                >
                  {t(line.timeKey)}
                </span>
              ) : null}
              {line.badgeKey ? (
                <motion.span
                  initial={animate ? { opacity: 0, y: 8 } : false}
                  animate={animate ? { opacity: 1, y: 0 } : undefined}
                  transition={{ ...bubbleMotion, delay: 0.25 }}
                  className="self-center"
                >
                  <span className="flex items-center gap-1.5 rounded-full border border-success/20 bg-success/10 px-3 py-1 text-xs font-bold text-success">
                    <BadgeCheck className="size-3.5" aria-hidden />
                    {t(line.badgeKey)}
                  </span>
                </motion.span>
              ) : null}
            </React.Fragment>
          ))}
          {typing ? <TypingBubble side={typing} /> : null}
        </div>

        {/* Mock composer (decorative) — pure chrome under the role="img"
            mock; the whole strip is aria-hidden and nothing inside is
            focusable (ISSUE-128). */}
        <div className="border-t p-3" aria-hidden>
          <div className="flex items-center gap-2 rounded-full border bg-muted/40 ps-4 pe-1.5 py-1.5">
            {/* ISSUE-128: a real <input> (even readOnly + tabIndex={-1}) under
                the role="img" mock tripped axe nested-interactive — the mock
                composer is pure chrome, so the "field" is a plain div with the
                same look (I-beam cursor kept for the hover affordance). */}
            <div className="min-w-0 flex-1 cursor-text truncate text-sm text-muted-foreground">
              {t("landing.chatInputPh")}
            </div>
            <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <SendHorizontal className="size-4 flip-rtl" />
            </span>
          </div>
        </div>
      </div>

      {/* Floating outcome badge — ONE remains (new-lead capture, lg only):
          the WhatsApp and appointment badges retired with the echo redesign
          (their content now lives in the echo cards — no duplicated
          semantics stacked on one card). QA S2: top-[22%] sat ON the main
          card's header row and covered the status line's second row — 30%
          parks it below the header (echo band + header are dvh-independent,
          so 30% clears it at every lg viewport height) while staying in the
          feed's top dead zone, above where the bottom-anchored bubbles start
          (VLM round 3: the end edge above the first bubble is clear copy). */}
      <FloatBadge
        icon={UserPlus}
        label={t("landing.floatLead")}
        className="top-[30%] end-[-8px] hidden lg:flex"
        delay={1.1}
        animate={animate}
      />

      {/* Echo 2 — operator console, in flow BELOW the main card, offset to
          the end edge: the -mt-3 rise covers only the composer's own p-3
          bottom padding (the send pill stays clear), so the card reads as a
          deliberate foreground layer. Content: status header, the real
          webhook event-stream line, and the appointment toast — the
          agent's outcomes landing in the console. sm+ only (REV-B #9): on
          375px it stacked ~90px of clutter below the composer — mobile
          keeps the main chat card + the WhatsApp echo and stops there. */}
      <div
        aria-hidden
        className="relative z-20 -mt-3 ms-auto hidden w-[72%] rotate-2 overflow-hidden rounded-2xl border bg-card/85 shadow-lg rtl:-rotate-2 sm:block"
      >
        <div className="flex items-center gap-2 border-b bg-muted/50 px-3 py-2">
          <span className="size-2 shrink-0 rounded-full bg-success" />
          <p className="truncate text-xs font-bold">{t("landing.chatAgentName")}</p>
        </div>
        <div className="flex flex-col gap-2 p-3">
          {/* Real event-stream line (the same shipped webhook event the
              showcase API fragment shows — lead.created; no invented
              events). Mono + dir=ltr: code is direction-neutral. */}
          <p dir="ltr" className="font-mono text-2xs leading-relaxed text-muted-foreground">
            webhook: lead.created · 200 OK
          </p>
          <div className="flex items-center gap-2 rounded-xl border border-success/25 bg-success/10 px-3 py-2.5">
            <CalendarCheck className="size-4 shrink-0 text-success" />
            <p className="text-xs font-semibold">{t("landing.heroEchoToast")}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
