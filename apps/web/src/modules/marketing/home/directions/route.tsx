import { cn } from "@workspace/ui";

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

const STATIONS = ["ask", "search", "answer", "team"] as const;
const DIALECTS = ["gulf", "levant", "egypt", "msa"] as const;

/**
 * Direction 1, the route line: one conversation is a transit line. The hero
 * is a single line across the page with four stops (ask, check sources,
 * answer with source, hand to your team); a rider travels it on a loop and
 * each stop's scene lights as it passes. Dialects are branches merging into
 * one answer; the handoff is the interchange to the inbox.
 */
export const RouteDirection = ({ t, session }: DirectionProps) => (
  <div className={s.root}>
    <section aria-labelledby="hero-title" data-io data-seen>
      <Container className="flex flex-col gap-12 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-end">
          <h1
            id="hero-title"
            className={cn(
              s.rise,
              "font-heading text-[2.6rem] leading-[1.2] font-semibold tracking-[-0.02em] text-balance sm:text-6xl lg:text-[4.25rem] ltr:leading-[1.05]",
            )}
          >
            {t("landing.hero.title")}
          </h1>
          <div
            className={cn(s.rise, "flex flex-col gap-6")}
            style={vars({ i: 2 })}
          >
            <p className="text-muted-foreground max-w-md text-lg text-pretty">
              {t("landing.hero.lede")}
            </p>
            <Ctas t={t} session={session} />
            <Trust t={t} />
          </div>
        </div>

        <div
          role="group"
          aria-label={t("landing.demo.label")}
          className="flex flex-col gap-6"
        >
          <div className="relative hidden px-2 sm:block" aria-hidden>
            <div className={s.track}>
              <div className={cn(s.rider, s.loop)}>
                <span className={s.riderDot} />
              </div>
            </div>
          </div>
          <ol className="grid gap-5 sm:grid-cols-4">
            {STATIONS.map((station, index) => (
              <li
                key={station}
                className={cn(s.stop, s.loop, "flex flex-col gap-3")}
                style={vars({ s: index })}
              >
                <p
                  className={cn(
                    "flex items-center gap-2 text-sm font-semibold",
                    station === "team" ? "text-foreground" : "text-primary",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "size-3 rounded-full border-[3px]",
                      station === "team"
                        ? "border-accent-saffron"
                        : "border-primary",
                    )}
                  />
                  {t(`landing.directions.stations.${station}`)}
                </p>
                <StationScene station={station} t={t} />
              </li>
            ))}
          </ol>
          <Caption t={t} />
        </div>
      </Container>
    </section>

    <section aria-labelledby="dialects-title" className="border-t" data-io>
      <Container className="grid gap-10 py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:py-28">
        <div className="flex flex-col gap-4">
          <h2
            id="dialects-title"
            className={cn(
              s.rise,
              "font-heading text-3xl leading-snug font-semibold text-balance sm:text-4xl",
            )}
          >
            {t("landing.dialects.title")}
          </h2>
          <p
            className={cn(s.rise, "text-muted-foreground max-w-md text-lg")}
            style={vars({ i: 1 })}
          >
            {t("landing.dialects.body")}
          </p>
        </div>
        <div className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
          <ul className="flex flex-col gap-5">
            {DIALECTS.map((dialect, index) => (
              <li
                key={dialect}
                className="grid grid-cols-[minmax(0,1fr)_3rem] items-center gap-3"
              >
                <div className={cn(s.rise)} style={vars({ i: index })}>
                  <p className="text-primary text-xs font-semibold">
                    {t(`landing.dialects.names.${dialect}`)}
                  </p>
                  <p className="text-base leading-relaxed sm:text-lg">
                    {t(`landing.dialects.q.${dialect}`)}
                  </p>
                </div>
                <div
                  className={s.branch}
                  style={vars({ i: index })}
                  aria-hidden
                />
              </li>
            ))}
          </ul>
          <div className="bg-card flex flex-col gap-2 rounded-xl border p-5 shadow-sm">
            <p className="text-primary text-xs font-semibold">
              {t("landing.directions.oneAnswer")}
            </p>
            <p className="leading-relaxed">{t("landing.dialects.a")}</p>
            <Source t={t} />
          </div>
        </div>
      </Container>
    </section>

    <section aria-labelledby="handoff-title" className="bg-muted/40 border-t">
      <Container className="flex flex-col gap-10 py-20 lg:py-28">
        <div className="flex max-w-2xl flex-col gap-4" data-io>
          <h2
            id="handoff-title"
            className={cn(
              s.rise,
              "font-heading text-3xl leading-snug font-semibold text-balance sm:text-4xl",
            )}
          >
            {t("landing.directions.handoffTitle")}
          </h2>
          <p
            className={cn(s.rise, "text-muted-foreground text-lg")}
            style={vars({ i: 1 })}
          >
            {t("landing.directions.handoffBody")}
          </p>
        </div>
        <HandoffStory t={t} />
        <Caption t={t} />
      </Container>
    </section>
  </div>
);

const StationScene = ({
  station,
  t,
}: {
  station: (typeof STATIONS)[number];
  t: DirectionProps["t"];
}) => {
  if (station === "ask")
    return <Bubble from="customer">{t("landing.demo.q1")}</Bubble>;
  if (station === "search")
    return (
      <ul className="flex flex-col gap-1.5 text-sm">
        {(["site", "faq", "shipping"] as const).map((source) => (
          <li
            key={source}
            className={cn(
              "rounded-lg border px-3 py-2",
              source === "shipping" &&
                "border-primary text-primary font-medium",
            )}
          >
            {t(`landing.directions.sources.${source}`)}
          </li>
        ))}
      </ul>
    );
  if (station === "answer")
    return (
      <Bubble from="agent" className="self-stretch">
        {t("landing.demo.a1")}
        <br />
        <Source t={t} />
      </Bubble>
    );
  return (
    <div className="border-accent-saffron rounded-xl border-2 px-4 py-3 text-sm">
      <p className="font-semibold">{t("landing.handoff.inbox")}</p>
      <p className="text-muted-foreground mt-1">{t("landing.demo.handoff")}</p>
    </div>
  );
};
