import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

import type { ComponentProps, ReactNode } from "react";

/** Page-width wrapper: 16 px gutters on phones, 24/32 px above. */
export const Container = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    {...props}
    className={cn("mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8", className)}
  />
);

/**
 * Below-the-fold block: the browser skips its layout and paint until it nears
 * the viewport, so the first paint only lays out the hero. The intrinsic size
 * is a placeholder height that the real one replaces once rendered.
 *
 * When the URL targets an element on the page (e.g. /ar#faq), every block
 * renders normally: otherwise the browser scrolls to the fragment using the
 * placeholder heights and lands in the wrong place once the real ones arrive.
 */
export const Deferred = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    {...props}
    className={cn(
      "[contain-intrinsic-size:auto_50rem] [content-visibility:auto] [main:has(:target)_&]:[content-visibility:visible]",
      className,
    )}
  />
);

export const Eyebrow = ({ className, ...props }: ComponentProps<"p">) => (
  <p
    {...props}
    className={cn("text-primary text-sm font-semibold", className)}
  />
);

/** Eyebrow, h2 and an optional lead paragraph for one landing section. */
export const SectionIntro = ({
  id,
  eyebrow,
  title,
  body,
  className,
  align = "start",
}: {
  id: string;
  eyebrow: string;
  title: string;
  body?: string;
  className?: string;
  align?: "start" | "center";
}) => (
  <div
    className={cn(
      "flex max-w-2xl flex-col gap-3",
      align === "center" && "mx-auto items-center text-center",
      className,
    )}
  >
    <Eyebrow>{eyebrow}</Eyebrow>
    <h2
      id={id}
      className="text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl rtl:leading-snug"
    >
      {title}
    </h2>
    {body ? (
      <p className="text-muted-foreground text-base text-pretty sm:text-lg">
        {body}
      </p>
    ) : null}
  </div>
);

/**
 * A static product mock: a card surface with the app's own border, radius and
 * elevation. `label` names it for assistive tech; the content stays readable
 * text so screen readers get the example, not a picture of it.
 */
export const MockFrame = ({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) => (
  <div
    role="group"
    aria-label={label}
    className={cn(
      "bg-card text-card-foreground overflow-hidden rounded-xl border shadow-lg",
      className,
    )}
  >
    {children}
  </div>
);

/** The citation chip the agent shows under an answer. */
export const SourceChip = ({
  label,
  name,
  className,
}: {
  label: string;
  name: string;
  className?: string;
}) => (
  <span
    className={cn(
      "bg-card text-muted-foreground inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs",
      className,
    )}
  >
    <Icons.BookOpen aria-hidden className="text-info size-3.5 shrink-0" />
    <span>
      {label}
      {": "}
      <span className="text-foreground font-medium">{name}</span>
    </span>
  </span>
);

/** "Illustrative example" marker for every mock that shows sample data. */
export const ExampleTag = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <span
    className={cn(
      "bg-secondary text-secondary-foreground inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
      className,
    )}
  >
    <Icons.Info aria-hidden className="size-3.5 shrink-0" />
    {children}
  </span>
);

export const CheckList = ({ items }: { items: string[] }) => (
  <ul className="flex flex-col gap-3">
    {items.map((item) => (
      <li key={item} className="flex items-start gap-3 text-base">
        <span
          aria-hidden
          className="bg-ai text-ai-foreground mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full rtl:mt-1"
        >
          <Icons.Check className="size-3.5" />
        </span>
        <span>{item}</span>
      </li>
    ))}
  </ul>
);
