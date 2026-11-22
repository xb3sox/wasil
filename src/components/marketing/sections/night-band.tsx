"use client";

/* ── Night band (ISSUE-127) — "answers while the world sleeps" ──────────
   The page's one dark room: a full-bleed ink-navy set piece between the
   mechanism (How it works) and the channels (Showcase). Constant across the
   theme toggle — a cinematic surface, not a mode. NO geography: the motif is
   a 24-hour dial (universal instrument grammar), with the agent's activity
   plotted on the night arc. Static by law, with ONE sanctioned exception
   (ISSUE-127 P9): the dial's "now" hand sweeps the dial once per 60s —
   the band's single quiet motion, a chronograph-second tick (linear, no
   easing, no glow; fully static under prefers-reduced-motion). The Living
   Console in the hero remains the page's primary ambient moment
   (ISSUE-082). */

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Reveal, SECTION_WRAP } from "./shared";

/* Timeline moments — the SAME three outcomes the console's ticker streams
   (webhook grammar: shipping answer, lead, appointment), now placed on a
   24h clock. Illustrative behavior, disclosed via nightNote (honesty law). */
const MOMENTS = [
  { at: "21:14", key: "landing.nightT1", hour: 21 + 14 / 60 },
  { at: "01:37", key: "landing.nightT2", hour: 1 + 37 / 60 },
  { at: "04:52", key: "landing.nightT3", hour: 4 + 52 / 60 },
] as const;

/* The dial's "now" marker — parked mid-night-arc (02:24). The P9 sweep
   rotates this hand around the dial once per 60s (see the marker block). */
const NOW_HOUR = 2 + 24 / 60;

const CX = 160;
const CY = 160;
const R_RING = 140;
/** Hour (0–24) → SVG point. Angle convention: 00:00 at top, clockwise.
 *  Coordinates are quantized to 2 decimals: Node and browsers disagree at
 *  the 14th float digit on trig results, which React surfaces as a
 *  hydration attribute mismatch — fixed precision is deterministic
 *  everywhere and invisible at SVG scale. */
function pt(hour: number, radius: number): { x: number; y: number } {
  const a = ((hour * 15 - 90) * Math.PI) / 180;
  const q = (v: number) => Math.round(v * 100) / 100;
  return { x: q(CX + radius * Math.cos(a)), y: q(CY + radius * Math.sin(a)) };
}

function HourDial({ active }: { active: number | null }) {
  const { t } = useI18n();
  // Night arc 20:00 → 06:00 (through midnight), drawn on the ring.
  const arcStart = pt(20, R_RING);
  const arcEnd = pt(6, R_RING);
  const now = pt(NOW_HOUR, R_RING);
  const nowOuter = pt(NOW_HOUR, R_RING + 11);
  const nowInner = pt(NOW_HOUR, R_RING - 7);
  return (
    <svg
      viewBox="0 0 320 320"
      role="img"
      aria-label={t("landing.nightDialAria")}
      className="mx-auto w-full max-w-[340px]"
    >
      {/* Base ring */}
      <circle cx={CX} cy={CY} r={R_RING} fill="none" stroke="var(--night-line)" strokeWidth="1" />
      {/* Hour ticks — major every 6h, minor otherwise. */}
      {Array.from({ length: 24 }, (_, h) => {
        const major = h % 6 === 0;
        const p1 = pt(h, R_RING);
        const p2 = pt(h, R_RING + (major ? 9 : 5));
        return (
          <line
            key={h}
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke={major ? "var(--night-dim)" : "var(--night-line)"}
            strokeWidth={major ? 1.5 : 1}
          />
        );
      })}
      {/* Hour labels (code grammar, direction-neutral). */}
      {[0, 6, 12, 18].map((h) => {
        const p = pt(h, R_RING - 22);
        return (
          <text
            key={h}
            x={p.x}
            y={p.y}
            textAnchor="middle"
            dominantBaseline="central"
            fill="var(--night-dim)"
            fontSize="11"
            fontFamily="var(--font-geist-mono)"
            letterSpacing="1"
          >
            {String(h).padStart(2, "0")}
          </text>
        );
      })}
      {/* The night arc — where the agent keeps working. */}
      <path
        d={`M ${arcStart.x} ${arcStart.y} A ${R_RING} ${R_RING} 0 0 1 ${arcEnd.x} ${arcEnd.y}`}
        fill="none"
        stroke="var(--night-teal)"
        strokeOpacity="0.55"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      {/* Activity moments — same grammar as the console ticker events. The
          hovered timeline row lights its dot (data link, not decoration). */}
      {MOMENTS.map((m, i) => {
        const p = pt(m.hour, R_RING);
        const on = active === i;
        return (
          <g key={m.at}>
            <circle cx={p.x} cy={p.y} r={on ? 10 : 7} fill="var(--night-teal)" fillOpacity={on ? 0.22 : 0.14} />
            <circle cx={p.x} cy={p.y} r={on ? 4 : 3} fill="var(--night-teal)" />
          </g>
        );
      })}
      {/* The "now" marker — a hairline spoke + dot, parked at 02:24.
          ISSUE-127 P9 (the band's one sanctioned motion): the hand sweeps
          the dial center once per 60s, like a clock's second hand —
          linear (no easing bounce), no glow, stopped dead under
          prefers-reduced-motion. Pure CSS on static markup (no JS clock,
          no Date()), so SSR and client emit identical bytes and hydration
          is exact. transform-box: view-box resolves the origin against
          the viewBox, so the rotation holds at any rendered SVG size. */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
.night-now-sweep {
  transform-box: view-box;
  transform-origin: ${CX}px ${CY}px;
  animation: night-now-sweep 60s linear infinite;
}
@keyframes night-now-sweep {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .night-now-sweep { animation: none; }
}`,
        }}
      />
      <g className="night-now-sweep">
        <line
          x1={nowInner.x}
          y1={nowInner.y}
          x2={nowOuter.x}
          y2={nowOuter.y}
          stroke="var(--night-ink)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx={now.x} cy={now.y} r="2.5" fill="var(--night-ink)" />
      </g>
      {/* Center readout. */}
      <text
        x={CX}
        y={CY - 6}
        textAnchor="middle"
        dominantBaseline="central"
        fill="var(--night-ink)"
        fontSize="30"
        fontWeight="700"
        fontFamily="var(--font-geist-mono)"
        letterSpacing="2"
      >
        24/7
      </text>
      <text
        x={CX}
        y={CY + 18}
        textAnchor="middle"
        dominantBaseline="central"
        fill="var(--night-dim)"
        fontSize="10"
        fontFamily="var(--font-geist-mono)"
        letterSpacing="2"
      >
        {t("landing.nightNow").toUpperCase()}
      </text>
    </svg>
  );
}

export function NightBand() {
  const { t, lang } = useI18n();
  const isAr = lang === "ar";
  // Hovered timeline row → the matching dial dot lights (the dots read as
  // DATA tied to the rows, not scattered decoration). Focus joins hover so
  // keyboard visitors get the same link.
  const [active, setActive] = React.useState<number | null>(null);
  return (
    <section
      // ISSUE-127 P18: py-16/24 → py-20/28 — the band is a MAJOR contrast
      // beat (the page's one dark room) but sat a step below its two framing
      // majors (how-it-works above, showcase below — both py-20/28), so the
      // ink set piece read as the smallest of the three consecutive bands.
      // Still NO border-y: the framing bands' own border-b / border-t draw
      // both joints — adding a second pair would stack into the only 2px
      // lines on an otherwise 1px-joint page (double-border law).
      className="relative overflow-hidden py-20 md:py-28"
      style={{
        // The set piece's ink ramp (token pair, constant across the theme
        // toggle) — flat law: no radial wash, no glow, the dial and the
        // hairlines carry the room.
        background: "linear-gradient(to bottom, var(--night-1), var(--night-0))",
        color: "var(--night-ink)",
      }}
    >
      {/* Star specks — a restrained field of 1px marks (static, decorative). */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          backgroundImage:
            "radial-gradient(1px 1px at 12% 22%, var(--night-line) 50%, transparent 51%), radial-gradient(1px 1px at 28% 68%, var(--night-line) 50%, transparent 51%), radial-gradient(1.5px 1.5px at 45% 14%, var(--night-line) 50%, transparent 51%), radial-gradient(1px 1px at 62% 82%, var(--night-line) 50%, transparent 51%), radial-gradient(1px 1px at 78% 30%, var(--night-line) 50%, transparent 51%), radial-gradient(1.5px 1.5px at 88% 62%, var(--night-line) 50%, transparent 51%), radial-gradient(1px 1px at 8% 78%, var(--night-line) 50%, transparent 51%), radial-gradient(1px 1px at 52% 46%, var(--night-line) 50%, transparent 51%)",
        }}
      />

      <div className={cn(SECTION_WRAP, "relative")}>
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <div>
            <Reveal>
              <p className={cn("text-[color:var(--night-teal)]", isAr ? "text-xs font-bold" : "telemetry")}>
                24/7
              </p>
              <h2
                // Same AR type-scale law as SectionHead's h2.
                className="mt-3 text-3xl font-bold text-balance tracking-tight md:text-4xl rtl:tracking-normal"
                style={{ color: "var(--night-ink)" }}
              >
                {t("landing.nightTitle")}
              </h2>
              <p
                className={cn("mt-4 max-w-lg", isAr ? "leading-loose" : "leading-relaxed")}
                style={{ color: "var(--night-dim)" }}
              >
                {t("landing.nightSub")}
              </p>
            </Reveal>

            {/* Overnight timeline — hairline-divided rows, mono tabular
                times. The dial's activity dots mirror these moments. */}
            <Reveal delay={0.08}>
              <ul className="mt-8 divide-y divide-[color:var(--night-line)]">
                {MOMENTS.map((m, i) => (
                  <li key={m.at} className="py-3.5 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      className="flex w-full items-center gap-4 rounded-lg px-1.5 py-0.5 text-start transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--night-teal)]"
                      style={{
                        // Night-teal hover tint — token via color-mix (ISSUE-045
                        // law: no hardcoded color literals), alpha-matched to the
                        // old inline oklch(0.75 0.1 185 / 0.07).
                        background:
                          active === i
                            ? "color-mix(in oklab, var(--night-teal) 7%, transparent)"
                            : "transparent",
                      }}
                      onMouseEnter={() => setActive(i)}
                      onMouseLeave={() => setActive(null)}
                      onFocus={() => setActive(i)}
                      onBlur={() => setActive(null)}
                      aria-label={`${m.at} — ${t(m.key)}`}
                    >
                      <span
                        dir="ltr"
                        className="shrink-0 rounded-md px-2 py-1 font-mono text-xs font-bold tabular-nums"
                        style={{
                          color: "var(--night-teal)",
                          // Token-derived chip tint (same color-mix law).
                          background: "color-mix(in oklab, var(--night-teal) 10%, transparent)",
                        }}
                      >
                        {m.at}
                      </span>
                      <span className="min-w-0 text-sm font-medium" style={{ color: "var(--night-ink)" }}>
                        {t(m.key)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-xs" style={{ color: "var(--night-dim)" }}>
                {t("landing.nightNote")}
              </p>
            </Reveal>
          </div>

          <Reveal delay={0.12} variant="scale">
            <HourDial active={active} />
          </Reveal>
        </div>
      </div>
    </section>
  );
}
