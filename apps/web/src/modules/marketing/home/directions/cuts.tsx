import { cn } from "@workspace/ui";

import { Container } from "../primitives";
import s from "./directions.module.css";
import { Bubble, Caption, Ctas, Source, Trust, vars } from "./parts";

import type { DirectionProps } from "./parts";

const STATIONS = ["ask", "search", "answer", "team"] as const;
const DIALECTS = ["gulf", "levant", "egypt", "msa"] as const;

/**
 * Direction 2, cuts and the recording: one idea per card, cut in turn like
 * a title sequence, beside a short silent recording of the Wasil interface
 * (question, sourced answer, handoff). Below, each idea gets one full-width
 * line that wipes in, then the same question cut through four dialects over
 * one fixed answer.
 */
export const CutsDirection = ({
  t,
  session,
  locale,
}: DirectionProps & { locale: string }) => {
  const lang = locale === "ar" ? "ar" : "en";
  return (
    <div className={s.root}>
      <section aria-labelledby="hero-title" data-io data-seen>
        <Container className="grid items-center gap-12 pt-10 pb-16 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:pt-16 lg:pb-24">
          <div className="flex flex-col gap-8">
            <h1
              id="hero-title"
              className={cn(
                s.rise,
                "font-heading text-3xl leading-snug font-semibold text-balance sm:text-4xl",
              )}
            >
              {t("landing.hero.title")}
            </h1>
            <div className={s.cutStack} aria-hidden>
              {STATIONS.map((station, index) => (
                <p
                  key={station}
                  className={cn(
                    s.cut,
                    s.loop,
                    "font-heading text-primary text-[3.25rem] leading-[1.25] font-bold tracking-[-0.02em] sm:text-7xl lg:text-[5.5rem] ltr:leading-[1.05]",
                    station === "team" && "text-foreground",
                  )}
                  style={vars({ s: index })}
                >
                  <span className={cn(s.cutInk, "block")}>
                    {t(`landing.directions.stations.${station}`)}
                  </span>
                </p>
              ))}
            </div>
            <p className="text-muted-foreground max-w-lg text-lg text-pretty">
              {t("landing.hero.lede")}
            </p>
            <Ctas t={t} session={session} />
            <Trust t={t} />
          </div>

          <figure className="flex flex-col gap-3" data-io>
            <div className="bg-card overflow-hidden rounded-2xl border shadow-xl">
              <video
                className={s.video}
                muted
                loop
                playsInline
                preload="none"
                poster={`/media/wasil-story-${lang}.webp`}
                aria-label={t("landing.directions.videoLabel")}
                width={384}
                height={lang === "ar" ? 418 : 514}
              >
                <source
                  src={`/media/wasil-story-${lang}.webm`}
                  type="video/webm"
                />
                <source
                  src={`/media/wasil-story-${lang}.mp4`}
                  type="video/mp4"
                />
              </video>
            </div>
            <figcaption>
              <Caption t={t} />
            </figcaption>
          </figure>
        </Container>
      </section>

      <section aria-labelledby="ideas-title" className="border-t">
        <Container className="flex flex-col py-16 lg:py-24">
          <h2 id="ideas-title" className="sr-only">
            {t("landing.directions.sourcesTitle")}
          </h2>
          {(
            [
              ["search", <SourcesFragment key="s" t={t} />],
              ["answer", <AnswerFragment key="a" t={t} />],
              ["team", <TeamFragment key="t" t={t} />],
            ] as const
          ).map(([station, fragment]) => (
            <div key={station} data-io className="flex flex-col">
              <div className={s.rule} aria-hidden />
              <div className="grid items-center gap-6 py-10 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:py-14">
                <p
                  className={cn(
                    s.idea,
                    "font-heading text-4xl leading-snug font-bold tracking-[-0.02em] sm:text-6xl ltr:leading-[1.05]",
                  )}
                >
                  {t(`landing.directions.stations.${station}`)}
                </p>
                <div className={s.rise} style={vars({ i: 2 })}>
                  {fragment}
                </div>
              </div>
            </div>
          ))}
        </Container>
      </section>

      <section
        aria-labelledby="dialects-title"
        className="bg-foreground text-background"
        data-io
      >
        <Container className="grid gap-10 py-20 lg:grid-cols-2 lg:py-28">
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
              className={cn(s.rise, "max-w-md text-lg opacity-85")}
              style={vars({ i: 1 })}
            >
              {t("landing.dialects.body")}
            </p>
          </div>
          <div className="flex flex-col gap-6">
            <div className={s.cutStack}>
              {DIALECTS.map((dialect, index) => (
                <div
                  key={dialect}
                  className={cn(s.cut, s.loop)}
                  style={vars({ s: index })}
                >
                  <div className={s.cutInk}>
                    <p className="text-accent-saffron text-sm font-semibold">
                      {t(`landing.dialects.names.${dialect}`)}
                    </p>
                    <p className="font-heading text-2xl leading-snug font-semibold sm:text-3xl">
                      {t(`landing.dialects.q.${dialect}`)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <div className="bg-background text-foreground rounded-xl p-5">
              <p className="text-primary text-xs font-semibold">
                {t("landing.directions.oneAnswer")}
              </p>
              <p className="mt-1 leading-relaxed">{t("landing.dialects.a")}</p>
              <Source t={t} />
            </div>
          </div>
        </Container>
      </section>
    </div>
  );
};

const SourcesFragment = ({ t }: { t: DirectionProps["t"] }) => (
  <ul className="flex flex-wrap gap-2">
    {(["site", "faq", "shipping"] as const).map((source) => (
      <li key={source} className="rounded-full border px-4 py-2 text-sm">
        {t(`landing.directions.sources.${source}`)}
      </li>
    ))}
  </ul>
);

const AnswerFragment = ({ t }: { t: DirectionProps["t"] }) => (
  <div className="flex flex-col gap-3">
    <Bubble from="customer">{t("landing.demo.q1")}</Bubble>
    <Bubble from="agent">
      {t("landing.demo.a1")}
      <br />
      <Source t={t} />
    </Bubble>
  </div>
);

const TeamFragment = ({ t }: { t: DirectionProps["t"] }) => (
  <div className="flex flex-col gap-3">
    <Bubble from="customer">{t("landing.demo.q3")}</Bubble>
    <p className="border-accent-saffron rounded-xl border-2 px-4 py-3 text-sm">
      {t("landing.demo.handoff")}
    </p>
  </div>
);
