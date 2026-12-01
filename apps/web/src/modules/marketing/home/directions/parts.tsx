import { cn } from "@workspace/ui";
import { buttonVariants } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

import { CtaButton } from "~/modules/marketing/layout/cta-button";

import s from "./directions.module.css";

import type { CSSProperties, ReactNode } from "react";
import type { getSession } from "~/lib/auth/server";
import type { getTranslation } from "~/lib/i18n";

export type T = Awaited<ReturnType<typeof getTranslation>>["t"];
export type Session = Awaited<ReturnType<typeof getSession>>;

export interface DirectionProps {
  t: T;
  session: Session;
}

/** CSS custom properties for the stagger / story timing in the module. */
export const vars = (values: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [`--${key}`, value]),
  ) as CSSProperties;

export const Ctas = ({ t, session }: DirectionProps) => (
  <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
    <CtaButton
      initialSession={session}
      label={t("landing.hero.primaryCta")}
      className={buttonVariants({ size: "lg", className: "text-base" })}
    />
    <a
      href="#how-it-works"
      className={buttonVariants({
        size: "lg",
        variant: "ghost",
        className: "text-base",
      })}
    >
      {t("landing.hero.secondaryCta")}
      <Icons.ArrowDown aria-hidden className="size-4" />
    </a>
  </div>
);

export const Trust = ({ t }: { t: T }) => (
  <ul className="text-muted-foreground flex flex-wrap gap-x-5 gap-y-2 text-sm">
    {(["free", "noCard", "languages"] as const).map((key) => (
      <li key={key} className="inline-flex items-center gap-1.5">
        <Icons.Check aria-hidden className="text-primary size-4" />
        {t(`landing.hero.trust.${key}`)}
      </li>
    ))}
  </ul>
);

/** A customer message (start side) or an agent message (end side). */
export const Bubble = ({
  from,
  children,
  className,
  style,
}: {
  from: "customer" | "agent";
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) => (
  <div
    style={style}
    className={cn(
      "max-w-[34ch] rounded-2xl px-4 py-2.5 text-[0.95rem] leading-relaxed",
      from === "customer"
        ? "bg-primary text-primary-foreground self-start rounded-ss-md"
        : "bg-card self-end rounded-se-md border",
      className,
    )}
  >
    {children}
  </div>
);

export const Source = ({ t, name }: { t: T; name?: string }) => (
  <span className="text-muted-foreground mt-2 inline-flex items-center gap-1.5 text-xs">
    <Icons.BookOpen aria-hidden className="text-primary size-3.5" />
    {t("landing.demo.source")}
    {": "}
    <span className="text-foreground font-medium">
      {name ?? t("landing.demo.sourceName")}
    </span>
  </span>
);

export const Caption = ({ t, className }: { t: T; className?: string }) => (
  <p className={cn("text-muted-foreground text-xs", className)}>
    {t("landing.demo.caption")}
  </p>
);

/**
 * The looping handoff story shared by directions 1 and 3: the chat plays out
 * (unsure answer, ask for a person), the conversation travels to the inbox
 * and lands there as the newest row. Final state = everything visible.
 */
export const HandoffStory = ({ t }: { t: T }) => {
  const customer = t("landing.handoff.customerName");
  return (
    <div
      data-io
      role="group"
      aria-label={t("landing.directions.handoffBody")}
      className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1fr)]"
    >
      <div className="bg-card flex flex-col gap-3 rounded-xl border p-4 shadow-sm">
        <p className="text-muted-foreground text-xs font-medium">
          {t("landing.handoff.widget")}
        </p>
        <Bubble
          from="customer"
          className={cn(s.beat, s.loop)}
          style={vars({ t: 0 })}
        >
          {t("landing.demo.q2")}
        </Bubble>
        <Bubble
          from="agent"
          className={cn(s.beat, s.loop)}
          style={vars({ t: 14 })}
        >
          {t("landing.demo.a2")}
        </Bubble>
        <Bubble
          from="customer"
          className={cn(s.beat, s.loop)}
          style={vars({ t: 30 })}
        >
          {t("landing.demo.q3")}
        </Bubble>
      </div>

      <div className={cn(s.transfer, "hidden lg:block")} aria-hidden>
        <span className={cn(s.transferToken, s.loop)} />
      </div>

      <div className="bg-card overflow-hidden rounded-xl border shadow-sm">
        <p className="text-muted-foreground border-b px-4 py-3 text-xs font-medium">
          {t("landing.handoff.inbox")}
        </p>
        <div className={cn(s.inboxNew, s.loop, "flex gap-3 px-4 py-4")}>
          <span className="bg-accent-saffron text-foreground grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold">
            {customer.slice(0, 1)}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold">{customer}</p>
            <p className="text-muted-foreground text-sm">
              {t("landing.demo.q3")}
            </p>
            <p className="text-primary mt-1 text-xs font-medium">
              {t("landing.demo.handoff")}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
