import { cn } from "@workspace/ui";
import { Bubble, BubbleContent } from "@workspace/ui-web/bubble";
import { Icons } from "@workspace/ui-web/icons";
import { Marker, MarkerContent, MarkerIcon } from "@workspace/ui-web/marker";
import {
  Message,
  MessageContent,
  MessageHeader,
} from "@workspace/ui-web/message";

import { getTranslation } from "~/lib/i18n";

import { MockFrame, SourceChip } from "./primitives";

import type { CSSProperties, ReactNode } from "react";

/**
 * The page's one authored motion moment: the exchange plays in once, line by
 * line. Text is in the DOM from the first paint and the whole sequence is
 * skipped under prefers-reduced-motion (motion-safe only), so the LCP h1 next
 * to it never waits on it.
 */
const Step = ({
  at,
  className,
  children,
}: {
  at: number;
  className?: string;
  children: ReactNode;
}) => (
  <div
    className={cn("motion-safe:animate-hero-rise", className)}
    style={{ "--hero-delay": `${at}ms` } as CSSProperties}
  >
    {children}
  </div>
);

const Customer = ({ label, text }: { label: string; text: string }) => (
  <Message align="end">
    <MessageContent>
      <MessageHeader className="sr-only">{label}</MessageHeader>
      <Bubble variant="secondary" align="end">
        <BubbleContent className="text-sm">
          <p dir="auto">{text}</p>
        </BubbleContent>
      </Bubble>
    </MessageContent>
  </Message>
);

const Agent = ({
  label,
  text,
  children,
}: {
  label: string;
  text: string;
  children?: ReactNode;
}) => (
  <Message align="start">
    <MessageContent className="gap-2">
      <MessageHeader className="gap-1.5 px-1">
        <Icons.Bot aria-hidden className="size-3.5" />
        <span>{label}</span>
      </MessageHeader>
      <Bubble variant="muted" className="max-w-[88%]">
        <BubbleContent className="bg-ai! text-ai-foreground! text-sm">
          <p dir="auto">{text}</p>
        </BubbleContent>
      </Bubble>
      {children}
    </MessageContent>
  </Message>
);

export const HeroDemo = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <figure className="relative mx-auto w-full max-w-md lg:max-w-none">
      <div className="bg-muted/70 rounded-2xl border p-3 sm:p-5">
        <MockFrame label={t("landing.demo.label")}>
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
              {t("landing.demo.aiChip")}
            </span>
          </div>

          <div className="flex flex-col gap-4 px-4 py-5">
            <Step at={250}>
              <Customer
                label={t("landing.demo.customer")}
                text={t("landing.demo.q1")}
              />
            </Step>
            <Step at={850}>
              <Agent
                label={t("landing.demo.aiChip")}
                text={t("landing.demo.a1")}
              >
                <SourceChip
                  label={t("landing.demo.source")}
                  name={t("landing.demo.sourceName")}
                  className="ms-1"
                />
              </Agent>
            </Step>
            <Step at={1650}>
              <Customer
                label={t("landing.demo.customer")}
                text={t("landing.demo.q2")}
              />
            </Step>
            <Step at={2250}>
              <Agent
                label={t("landing.demo.aiChip")}
                text={t("landing.demo.a2")}
              />
            </Step>
            <Step at={2850}>
              <Customer
                label={t("landing.demo.customer")}
                text={t("landing.demo.q3")}
              />
            </Step>
            <Step at={3350}>
              <Marker className="justify-center">
                <MarkerIcon>
                  <Icons.Headset className="text-warning" />
                </MarkerIcon>
                <MarkerContent className="text-center text-xs">
                  {t("landing.demo.handoff")}
                </MarkerContent>
              </Marker>
            </Step>
          </div>

          <div aria-hidden className="border-t px-4 py-3">
            <div className="bg-background text-muted-foreground flex h-10 items-center justify-between rounded-lg border px-3 text-sm">
              <span>{t("landing.demo.composer")}</span>
              <Icons.SendHorizontal className="text-primary size-4 rtl:-scale-x-100" />
            </div>
          </div>
        </MockFrame>
      </div>
      <figcaption className="text-muted-foreground mt-3 flex items-center justify-center gap-1.5 text-center text-xs">
        <Icons.Info aria-hidden className="size-3.5 shrink-0" />
        {t("landing.demo.caption")}
      </figcaption>
    </figure>
  );
};
