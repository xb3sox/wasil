import { Icons } from "@workspace/ui-web/icons";

import { getTranslation } from "~/lib/i18n";

import { ChatStage } from "./chat-stage";
import { SourceChip, Words } from "./primitives";

import type { CSSProperties, ReactNode } from "react";

/**
 * The hero's live chat (#271, section 1), on the indigo stage (CSS only,
 * no image on the LCP path): a store's website agent answers
 * from a source, says when it cannot verify something, and hands over to the
 * team. It is server-rendered in its final state, so it paints as a static
 * card (the poster); after load the CSS timeline replays it once: message
 * pop-ins, a short "thinking" beat and the answer arriving word by word.
 * Reduced motion keeps the static card.
 */

export const at = (ms: number) => ({ "--at": `${ms}ms` }) as CSSProperties;

export const Customer = ({
  label,
  text,
  ms,
  lang,
}: {
  label: string;
  text: string;
  ms: number;
  lang?: string;
}) => (
  <li data-at style={at(ms)} className="flex justify-end">
    <p className="bg-secondary text-secondary-foreground max-w-[85%] rounded-2xl rounded-ee-md px-3.5 py-2 text-sm">
      <span className="sr-only">{label}: </span>
      <bdi dir="auto" lang={lang}>
        {text}
      </bdi>
    </p>
  </li>
);

export const Agent = ({
  label,
  thinking,
  text,
  ms,
  lang,
  children,
}: {
  label: string;
  thinking: string;
  text: string;
  ms: number;
  lang?: string;
  children?: ReactNode;
}) => (
  <li data-at style={at(ms)} className="flex flex-col items-start gap-1.5">
    <div className="bg-ai text-ai-foreground relative max-w-[88%] rounded-2xl rounded-es-md px-3.5 py-2 text-sm">
      <span className="sr-only">{label}: </span>
      <span
        data-thinking
        aria-hidden
        style={at(ms)}
        className="bg-ai absolute inset-0 flex items-center gap-1 rounded-[inherit] px-3.5"
      >
        <span className="bg-ai-foreground size-1.5 rounded-full" />
        <span className="bg-ai-foreground size-1.5 rounded-full" />
        <span className="bg-ai-foreground size-1.5 rounded-full" />
        <span className="ms-1.5 truncate text-xs">{thinking}</span>
      </span>
      <bdi dir="auto" lang={lang} data-typed style={at(ms + 700)}>
        <Words text={text} />
      </bdi>
    </div>
    {children}
  </li>
);

export const HeroDemo = async () => {
  const { t } = await getTranslation({ ns: "marketing" });
  const customer = t("landing.demo.customer");
  const agent = t("landing.demo.aiChip");
  const thinking = t("landing.demo.thinking");

  return (
    <figure className="relative mx-auto w-full max-w-lg lg:max-w-none">
      <ChatStage
        trigger="load"
        replayLabel={t("landing.demo.replay")}
        replayClassName="bottom-1.5 end-1.5 text-(--stage-indigo-ink) hover:bg-white/12 hover:text-(--stage-indigo-ink) focus-visible:outline-(--stage-indigo-ink) sm:bottom-3 sm:end-3"
        className="stage rounded-2xl p-4 pb-14 sm:p-8 sm:pb-16 lg:p-10 lg:pb-16"
      >
        <div
          role="group"
          aria-label={t("landing.demo.label")}
          className="bg-card text-card-foreground overflow-hidden rounded-2xl shadow-lg"
        >
          <div className="flex items-center gap-3 border-b px-4 py-3">
            <span
              aria-hidden
              className="bg-primary text-primary-foreground flex size-9 shrink-0 items-center justify-center rounded-full"
            >
              <Icons.MessageCircle className="size-4.5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {t("landing.demo.agentName")}
              </p>
              <p className="text-muted-foreground truncate text-xs">
                {t("landing.demo.online")}
              </p>
            </div>
            <span className="bg-ai text-ai-foreground shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium">
              {agent}
            </span>
          </div>

          <ol className="flex flex-col gap-3 px-4 py-5">
            <Customer label={customer} text={t("landing.demo.q1")} ms={0} />
            <Agent
              label={agent}
              thinking={thinking}
              text={t("landing.demo.a1")}
              ms={400}
            >
              <span data-at style={at(1800)} className="ms-1 inline-flex">
                <SourceChip
                  label={t("landing.demo.source")}
                  name={t("landing.demo.sourceName")}
                />
              </span>
            </Agent>
            <Customer label={customer} text={t("landing.demo.q2")} ms={2300} />
            <Agent
              label={agent}
              thinking={thinking}
              text={t("landing.demo.a2")}
              ms={2700}
            />
            <Customer label={customer} text={t("landing.demo.q3")} ms={3900} />
            <li
              data-at
              style={at(4300)}
              className="text-muted-foreground flex items-center justify-center gap-2 py-1 text-center text-xs"
            >
              <Icons.Headset
                aria-hidden
                className="text-warning size-4 shrink-0"
              />
              <span>{t("landing.demo.handoff")}</span>
            </li>
          </ol>
        </div>
      </ChatStage>
      <figcaption className="text-muted-foreground mt-3 flex items-center justify-center gap-1.5 text-center text-xs">
        <Icons.Info aria-hidden className="size-3.5 shrink-0" />
        {t("landing.demo.caption")}
      </figcaption>
    </figure>
  );
};
