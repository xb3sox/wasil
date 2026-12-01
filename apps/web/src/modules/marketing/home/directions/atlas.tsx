import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

import { Container } from "../primitives";
import s from "./directions.module.css";
import {
  Bubble,
  Caption,
  Ctas,
  HandoffStory,
  Source,
  Trust,
  vars,
} from "./parts";

import type { DirectionProps } from "./parts";

/** The Arabic wordmark, the same in every locale. */
const WORDMARK = "واصل";

const DIALECTS = ["gulf", "levant", "egypt", "msa"] as const;

/** Corner placement of each voice around the hub (logical, mirrors in RTL). */
const PLACE = [
  "lg:top-0 lg:start-0",
  "lg:top-0 lg:end-0 lg:text-end",
  "lg:bottom-0 lg:start-0",
  "lg:bottom-0 lg:end-0 lg:text-end",
] as const;

/** Wires from each corner to the hub (viewBox 1000 x 480, symmetric). */
const WIRES = [
  "M 180 150 C 300 150, 380 200, 500 240",
  "M 820 150 C 700 150, 620 200, 500 240",
  "M 180 330 C 300 330, 380 280, 500 240",
  "M 820 330 C 700 330, 620 280, 500 240",
] as const;

/**
 * Direction 3, the dialect constellation: the hero is a field of voices,
 * the same question in four dialects around one hub. Each voice speaks in
 * turn, a wire draws from it to the hub and the hub answers once, from the
 * same source. Below: sources being added, then the answer that cites them;
 * then the handoff into the inbox.
 */
export const AtlasDirection = ({ t, session }: DirectionProps) => (
  <div className={s.root}>
    <section aria-labelledby="hero-title" data-io data-seen>
      <Container className="flex flex-col items-center gap-8 pt-12 pb-10 text-center lg:pt-16">
        <h1
          id="hero-title"
          className={cn(
            s.rise,
            "font-heading max-w-4xl text-[2.5rem] leading-[1.25] font-semibold tracking-[-0.02em] text-balance sm:text-6xl ltr:leading-[1.05]",
          )}
        >
          {t("landing.hero.title")}
        </h1>
        <p
          className={cn(
            s.rise,
            "text-muted-foreground max-w-xl text-lg text-pretty",
          )}
          style={vars({ i: 1 })}
        >
          {t("landing.hero.lede")}
        </p>
        <div
          className={cn(s.rise, "flex flex-col items-center gap-5")}
          style={vars({ i: 2 })}
        >
          <Ctas t={t} session={session} />
          <Trust t={t} />
        </div>
      </Container>

      <Container className="pb-16 lg:pb-24">
        <div
          role="group"
          aria-label={t("landing.dialects.body")}
          className="relative flex flex-col gap-6 lg:block lg:h-[30rem]"
        >
          <svg
            aria-hidden
            viewBox="0 0 1000 480"
            preserveAspectRatio="none"
            className="absolute inset-0 hidden size-full lg:block"
          >
            {WIRES.map((d, index) => (
              <path
                key={d}
                d={d}
                pathLength={1}
                className={cn(s.wire, s.loop)}
                style={vars({ s: index })}
              />
            ))}
          </svg>
          {DIALECTS.map((dialect, index) => (
            <figure
              key={dialect}
              className={cn(
                s.voice,
                s.loop,
                "lg:absolute lg:max-w-[22rem]",
                PLACE[index],
              )}
              style={vars({ s: index })}
            >
              <figcaption className="text-primary text-sm font-semibold">
                {t(`landing.dialects.names.${dialect}`)}
              </figcaption>
              <blockquote className="font-heading text-xl leading-relaxed font-medium sm:text-2xl">
                {t(`landing.dialects.q.${dialect}`)}
              </blockquote>
            </figure>
          ))}
          <div
            className={cn(
              s.hub,
              s.loop,
              "bg-card relative mx-auto flex max-w-sm flex-col gap-2 rounded-2xl border p-5 text-start lg:absolute lg:inset-x-0 lg:top-1/2 lg:-translate-y-1/2",
            )}
          >
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span className="font-heading text-primary text-lg" lang="ar">
                {WORDMARK}
              </span>
              <span className="text-muted-foreground font-normal">
                {t("landing.directions.oneAnswer")}
              </span>
            </p>
            <p className="leading-relaxed">{t("landing.dialects.a")}</p>
            <Source t={t} />
          </div>
        </div>
        <Caption t={t} className="mt-6 text-center" />
      </Container>
    </section>

    <section aria-labelledby="sources-title" className="border-t" data-io>
      <Container className="grid items-center gap-12 py-20 lg:grid-cols-2 lg:py-28">
        <div className="flex flex-col gap-4">
          <h2
            id="sources-title"
            className={cn(
              s.rise,
              "font-heading text-3xl leading-snug font-semibold text-balance sm:text-4xl",
            )}
          >
            {t("landing.directions.sourcesTitle")}
          </h2>
          <p
            className={cn(s.rise, "text-muted-foreground max-w-md text-lg")}
            style={vars({ i: 1 })}
          >
            {t("landing.trained.body")}
          </p>
        </div>
        <div className="bg-card flex flex-col gap-4 rounded-2xl border p-5 shadow-sm">
          <ul className="flex flex-col gap-2">
            {(["site", "faq", "shipping"] as const).map((source, index) => (
              <li
                key={source}
                className={cn(
                  s.added,
                  s.loop,
                  "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm",
                )}
                style={vars({ t: index * 8 })}
              >
                <svg
                  aria-hidden
                  viewBox="0 0 24 24"
                  className="text-primary size-5 shrink-0"
                >
                  <path
                    className={s.check}
                    d="M5 12.5l4.5 4.5L19 7.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="font-medium">
                  {t(`landing.directions.sources.${source}`)}
                </span>
                <Icons.FileText
                  aria-hidden
                  className="text-muted-foreground ms-auto size-4"
                />
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-3 border-t pt-4">
            <Bubble
              from="customer"
              className={cn(s.added, s.loop)}
              style={vars({ t: 34 })}
            >
              {t("landing.demo.q1")}
            </Bubble>
            <Bubble
              from="agent"
              className={cn(s.added, s.loop)}
              style={vars({ t: 46 })}
            >
              {t("landing.demo.a1")}
              <br />
              <Source t={t} />
            </Bubble>
          </div>
        </div>
      </Container>
    </section>

    <section aria-labelledby="handoff-title" className="bg-muted/40 border-t">
      <Container className="flex flex-col gap-10 py-20 lg:py-28">
        <h2
          id="handoff-title"
          data-io
          className="font-heading max-w-2xl text-3xl leading-snug font-semibold text-balance sm:text-4xl"
        >
          {t("landing.directions.handoffTitle")}
        </h2>
        <HandoffStory t={t} />
        <Caption t={t} />
      </Container>
    </section>
  </div>
);
