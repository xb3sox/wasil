import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

import { getTranslation } from "~/lib/i18n";

import { ChatStage } from "./chat-stage";
import { at } from "./hero-demo";
import { Container, ExampleTag, SectionTitle } from "./primitives";

import type { ReactNode } from "react";

/** Conversations and handoffs per day, two weeks (sample shape only). */
const BARS = [
  [38, 6],
  [52, 9],
  [44, 5],
  [61, 8],
  [57, 11],
  [70, 7],
  [48, 4],
  [66, 10],
  [74, 9],
  [59, 6],
  [81, 12],
  [77, 8],
  [88, 10],
  [92, 9],
] as const;

/** Sample identifiers shown inside the mini UIs (not copy). */
const SAMPLE_HOSTED_PATH = "/chat/al-reef";
const SAMPLE_EXPORT_FILE = "conversations";

type T = Awaited<ReturnType<typeof getTranslation>>["t"];

type CellId =
  | "analytics"
  | "notify"
  | "replies"
  | "labels"
  | "prechat"
  | "hosted"
  | "export";

/**
 * The product suite as a bento of live mini UIs (#271, section 7). Each cell
 * is one shipped feature: a two-tone sentence (bold lead, muted rest) over a
 * small, real-looking piece of the app that plays once in view. The cells
 * are illustrations (aria-hidden); the sentence carries the meaning.
 *
 * Cell structure (text row and visual row aligned across a row of cells with
 * `grid-rows-subgrid`) ported from Tailark veil `features/one`
 * (github.com/tailark/blocks, MIT, (c) 2025 Irung), to logical properties.
 */
export const Bento = async () => {
  const { t } = await getTranslation({ ns: ["marketing", "dashboard"] });

  return (
    <section
      id="features"
      aria-labelledby="features-title"
      className="bg-muted/40 scroll-mt-20 border-y py-20 sm:py-28"
    >
      <Container className="flex flex-col gap-10 sm:gap-14">
        <SectionTitle
          id="features-title"
          text={t("landing.features.title")}
          className="reveal max-w-4xl"
        />

        <ChatStage trigger="view">
          <ul className="bg-border grid gap-px overflow-hidden rounded-2xl border sm:grid-cols-2 lg:grid-cols-6">
            <Cell id="analytics" t={t} className="sm:col-span-2 lg:col-span-4">
              <Analytics t={t} />
            </Cell>
            <Cell id="notify" t={t} className="lg:col-span-2">
              <Notifications t={t} />
            </Cell>
            <Cell id="replies" t={t} className="lg:col-span-2">
              <Replies t={t} />
            </Cell>
            <Cell id="labels" t={t} className="lg:col-span-2">
              <Labels t={t} />
            </Cell>
            <Cell id="prechat" t={t} className="lg:col-span-2">
              <PreChat t={t} />
            </Cell>
            <Cell id="hosted" t={t} className="lg:col-span-3">
              <Hosted t={t} />
            </Cell>
            <Cell id="export" t={t} className="lg:col-span-3">
              <Export />
            </Cell>
          </ul>
        </ChatStage>
        <ExampleTag className="-mt-4 sm:-mt-8">
          {t("landing.example")}
        </ExampleTag>
      </Container>
    </section>
  );
};

const Cell = ({
  id,
  t,
  className,
  children,
}: {
  id: CellId;
  t: T;
  className?: string;
  children: ReactNode;
}) => (
  <li
    className={cn(
      "bg-background row-span-2 grid grid-rows-subgrid gap-6 overflow-hidden p-5 sm:p-7",
      className,
    )}
  >
    <h3 className="max-w-md text-base leading-snug text-pretty sm:text-lg">
      <span className="font-semibold">
        {t(`landing.features.items.${id}.lead`)}
      </span>{" "}
      <span className="text-muted-foreground">
        {t(`landing.features.items.${id}.rest`)}
      </span>
    </h3>
    <div
      aria-hidden
      className="relative flex items-end justify-center sm:min-h-44"
    >
      {children}
    </div>
  </li>
);

const Panel = ({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) => (
  <div
    className={cn(
      "bg-card text-card-foreground w-full rounded-xl border p-4 shadow-sm",
      className,
    )}
  >
    {children}
  </div>
);

const Analytics = ({ t }: { t: T }) => (
  <Panel className="flex flex-col gap-4">
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <span className="font-semibold">
        {t("dashboard:analytics.chart.title")}
      </span>
      <span className="text-muted-foreground flex items-center gap-3">
        <span className="flex items-center gap-1.5">
          <span className="bg-chart-1 size-2 rounded-sm" />
          {t("landing.features.analytics.conversations")}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="bg-chart-3 size-2 rounded-sm" />
          {t("landing.features.analytics.handoffs")}
        </span>
      </span>
    </div>
    <div className="flex h-32 items-end gap-1.5 sm:gap-2">
      {BARS.map(([total, handoffs], index) => (
        <div
          key={index}
          data-grow
          style={at(index * 45)}
          className="flex h-full flex-1 flex-col justify-end gap-0.5"
        >
          <span
            className="bg-chart-3 block rounded-t-[3px]"
            style={{ height: `${handoffs}%` }}
          />
          <span
            className="bg-chart-1 block rounded-b-[3px]"
            style={{ height: `${total - handoffs}%` }}
          />
        </div>
      ))}
    </div>
  </Panel>
);

const Notifications = ({ t }: { t: T }) => {
  const rows = [
    { key: "handoff", icon: Icons.Headset, tone: "text-warning" },
    { key: "lead", icon: Icons.UserRoundPlus, tone: "text-primary" },
    { key: "appointment", icon: Icons.Calendar, tone: "text-info" },
  ] as const;
  return (
    <Panel className="flex flex-col gap-1 p-2">
      <p className="flex items-center justify-between px-2 py-1.5 text-xs font-semibold">
        {t("dashboard:inbox.notifications.title")}
        <Icons.Bell className="text-muted-foreground size-3.5" />
      </p>
      {rows.map(({ key, icon: Icon, tone }, index) => (
        <p
          key={key}
          data-at
          style={at(200 + index * 350)}
          className={cn(
            "flex items-center gap-2.5 rounded-lg px-2 py-2 text-xs",
            index === 0 && "bg-accent text-accent-foreground",
          )}
        >
          <Icon className={cn("size-4 shrink-0", index > 0 && tone)} />
          <span className="min-w-0 flex-1 truncate">
            {t(`landing.features.notify.${key}`)}
          </span>
        </p>
      ))}
    </Panel>
  );
};

const Replies = ({ t }: { t: T }) => (
  <div className="flex w-full flex-col gap-2">
    <Panel className="flex flex-col gap-0.5 p-1.5">
      {(["delivery", "returns", "hours"] as const).map((key, index) => (
        <p
          key={key}
          data-at
          style={at(500 + index * 120)}
          className={cn(
            "flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs",
            index === 0 && "bg-accent text-accent-foreground font-medium",
          )}
        >
          <span className="truncate">
            {t(`landing.features.replies.${key}`)}
          </span>
          {index === 0 ? (
            <Icons.SendHorizontal className="size-3.5 shrink-0 rtl:-scale-x-100" />
          ) : null}
        </p>
      ))}
    </Panel>
    <Panel className="flex items-center gap-2 py-3">
      <span dir="ltr" className="font-mono text-sm">
        /
      </span>
      <span className="text-sm">{t("landing.features.replies.query")}</span>
      <span className="bg-foreground h-4 w-px" />
    </Panel>
  </div>
);

const Labels = ({ t }: { t: T }) => (
  <Panel className="flex flex-col gap-3">
    <div className="flex items-center gap-3">
      <span className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-medium">
        {Array.from(t("landing.inbox.rows.three.name"))[0]}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">
          {t("landing.inbox.rows.three.name")}
        </span>
        <span className="text-muted-foreground truncate text-xs">
          {t("landing.inbox.rows.three.preview")}
        </span>
      </div>
    </div>
    <div className="flex flex-wrap gap-1.5">
      {(["delivery", "returns", "vip"] as const).map((key, index) => (
        <span
          key={key}
          data-at
          style={at(300 + index * 250)}
          className="bg-secondary text-secondary-foreground inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
        >
          <Icons.Tag className="size-3" />
          {t(`landing.features.labels.${key}`)}
        </span>
      ))}
    </div>
  </Panel>
);

const PreChat = ({ t }: { t: T }) => (
  <Panel className="flex flex-col gap-3">
    {(
      [
        ["name", "landing.leads.lead.name", false],
        ["phone", "landing.leads.lead.phone", true],
      ] as const
    ).map(([field, value, ltr], index) => (
      <div key={field} className="flex flex-col gap-1">
        <span className="text-muted-foreground text-xs">
          {t(`dashboard:leads.fields.${field}`)}
        </span>
        <span className="bg-background flex h-9 items-center rounded-md border px-3 text-sm">
          <span
            data-at
            style={at(300 + index * 500)}
            dir={ltr ? "ltr" : undefined}
            className={cn(ltr && "font-mono text-xs")}
          >
            {t(value)}
          </span>
        </span>
      </div>
    ))}
    <span
      data-at
      style={at(1300)}
      className="bg-primary text-primary-foreground flex h-9 items-center justify-center rounded-md text-sm font-medium"
    >
      {t("landing.features.prechat.start")}
    </span>
  </Panel>
);

const Hosted = ({ t }: { t: T }) => (
  <Panel className="flex flex-col gap-3 p-0">
    <div className="flex items-center gap-2 border-b px-3 py-2">
      <span className="flex gap-1">
        <span className="bg-border size-2 rounded-full" />
        <span className="bg-border size-2 rounded-full" />
        <span className="bg-border size-2 rounded-full" />
      </span>
      <span className="bg-muted text-muted-foreground flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 text-xs">
        <Icons.Lock className="size-3 shrink-0" />
        <span dir="ltr" className="truncate font-mono">
          {SAMPLE_HOSTED_PATH}
        </span>
      </span>
    </div>
    <div className="flex flex-col gap-2 px-4 pb-4">
      <p
        data-at
        style={at(300)}
        className="bg-ai text-ai-foreground w-fit max-w-[90%] rounded-2xl rounded-es-md px-3 py-2 text-sm"
      >
        {t("landing.features.hosted.greeting")}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {(["delivery", "returns"] as const).map((key, index) => (
          <span
            key={key}
            data-at
            style={at(700 + index * 200)}
            className="text-foreground rounded-full border px-2.5 py-1 text-xs"
          >
            {t(`landing.features.hosted.prompts.${key}`)}
          </span>
        ))}
      </div>
    </div>
  </Panel>
);

const Export = () => (
  <Panel className="flex flex-col gap-2">
    {(["csv", "json"] as const).map((format, index) => (
      <p
        key={format}
        data-at
        style={at(300 + index * 300)}
        className="flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm"
      >
        <Icons.FileText className="text-muted-foreground size-4 shrink-0" />
        <span
          dir="ltr"
          className="min-w-0 flex-1 truncate text-start font-mono text-xs"
        >
          {`${SAMPLE_EXPORT_FILE}.${format}`}
        </span>
        <Icons.Download className="text-primary size-4 shrink-0" />
      </p>
    ))}
  </Panel>
);
