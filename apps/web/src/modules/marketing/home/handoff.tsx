import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";

import { getTranslation } from "~/lib/i18n";

import { ChatStage } from "./chat-stage";
import { at } from "./hero-demo";
import { Container, TwoTone } from "./primitives";

/**
 * Handoff into the inbox (#271, section 5), in the night band: a constant
 * ink-navy surface in both themes (`.night` in themes/brand.css). The
 * customer asks for a person in the website chat, the conversation arrives in
 * the team's inbox as waiting, a teammate takes over and replies. CSS
 * timeline started when the band scrolls into view; the final state is the
 * server HTML, and reduced motion keeps it.
 */
export const Handoff = async () => {
  const { t } = await getTranslation({ ns: ["marketing", "dashboard"] });
  const name = t("landing.handoff.customerName");

  const others = [
    { key: "two", state: t("dashboard:inbox.handling.ai") },
    { key: "three", state: t("dashboard:inbox.handling.closed") },
  ] as const;

  return (
    <section
      id="inbox"
      aria-labelledby="inbox-title"
      className="night dark scroll-mt-20 py-20 sm:py-28"
    >
      <Container className="flex flex-col gap-12">
        <div className="reveal flex max-w-3xl flex-col gap-4">
          <h2
            id="inbox-title"
            className="font-heading text-3xl leading-[1.1] font-semibold tracking-[-0.02em] text-balance sm:text-4xl lg:text-5xl rtl:leading-[1.3]"
          >
            <TwoTone text={t("landing.inbox.title")} />
          </h2>
          <p className="text-muted-foreground max-w-2xl text-base text-pretty sm:text-lg">
            {t("landing.inbox.body")}
          </p>
        </div>

        <ChatStage
          trigger="view"
          className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,0.8fr)_auto_minmax(0,1.4fr)] lg:gap-6"
        >
          {/* 1. The website chat */}
          <div
            role="group"
            aria-label={t("landing.handoff.widget")}
            className="bg-card flex flex-col overflow-hidden rounded-2xl border"
          >
            <p className="text-muted-foreground flex items-center gap-2 border-b px-4 py-3 text-xs font-medium">
              <Icons.MonitorSmartphone aria-hidden className="size-4" />
              {t("landing.handoff.widget")}
            </p>
            <ol className="flex flex-1 flex-col justify-end gap-3 p-4 text-sm">
              <li data-at style={at(0)} className="flex justify-end">
                <p className="bg-secondary text-secondary-foreground max-w-[90%] rounded-2xl rounded-ee-md px-3.5 py-2">
                  <bdi dir="auto">{t("landing.inbox.thread.q")}</bdi>
                </p>
              </li>
              <li data-at style={at(500)} className="flex justify-end">
                <p className="bg-secondary text-secondary-foreground max-w-[90%] rounded-2xl rounded-ee-md px-3.5 py-2">
                  <bdi dir="auto">{t("landing.demo.q3")}</bdi>
                </p>
              </li>
              <li
                data-at
                style={at(1000)}
                className="bg-warning/15 text-foreground flex items-start gap-2 rounded-xl px-3 py-2 text-xs"
              >
                <Icons.Headset
                  aria-hidden
                  className="text-warning mt-0.5 size-4 shrink-0"
                />
                <span>{t("landing.demo.handoff")}</span>
              </li>
            </ol>
          </div>

          {/* Connector: horizontal on desktop (mirrors in RTL), vertical on phones. */}
          <div
            aria-hidden
            data-at
            style={at(1400)}
            className="flex items-center justify-center text-(--brand-highlight)"
          >
            <Icons.ArrowRight className="size-6 max-lg:rotate-90 rtl:-scale-x-100 max-lg:rtl:scale-x-100" />
          </div>

          {/* 2. The team's inbox */}
          <div
            role="group"
            aria-label={t("landing.handoff.inbox")}
            className="bg-card grid overflow-hidden rounded-2xl border sm:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]"
          >
            <div className="border-b sm:border-e sm:border-b-0">
              <p className="text-muted-foreground flex items-center gap-2 border-b px-4 py-3 text-xs font-medium">
                <Icons.Inbox aria-hidden className="size-4" />
                {t("landing.handoff.inbox")}
              </p>
              <ul className="text-sm">
                <li
                  data-at
                  style={at(1700)}
                  className="bg-accent text-accent-foreground flex flex-col gap-1 border-b px-4 py-3"
                >
                  <span className="flex items-center justify-between gap-2 font-medium">
                    <span className="truncate">{name}</span>
                    <span className="bg-warning text-warning-foreground text-2xs shrink-0 rounded-full px-2 py-0.5 font-medium">
                      {t("dashboard:inbox.handling.waiting")}
                    </span>
                  </span>
                  <span className="truncate text-xs opacity-80">
                    {t("landing.demo.q3")}
                  </span>
                </li>
                {others.map((row) => (
                  <li
                    key={row.key}
                    className="flex flex-col gap-1 border-b px-4 py-3 last:border-b-0"
                  >
                    <span className="flex items-center justify-between gap-2 font-medium">
                      <span className="truncate">
                        {t(`landing.inbox.rows.${row.key}.name`)}
                      </span>
                      <span className="text-muted-foreground text-2xs shrink-0">
                        {row.state}
                      </span>
                    </span>
                    <span className="text-muted-foreground truncate text-xs">
                      {t(`landing.inbox.rows.${row.key}.preview`)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex min-w-0 flex-col">
              <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
                <span className="min-w-0 truncate text-sm font-semibold">
                  {name}
                  <span className="text-muted-foreground ms-2 text-xs font-normal">
                    {t("dashboard:inbox.channels.widget")}
                  </span>
                </span>
                <span
                  data-at
                  style={at(2400)}
                  className="border-input inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium"
                >
                  <Icons.Bot aria-hidden className="size-3.5" />
                  {t("dashboard:inbox.actions.resumeAi")}
                </span>
              </div>
              <ol className="flex flex-1 flex-col justify-end gap-3 p-4 text-sm">
                <li className="flex">
                  <p className="bg-secondary text-secondary-foreground max-w-[88%] rounded-2xl rounded-es-md px-3.5 py-2">
                    <bdi dir="auto">{t("landing.inbox.thread.q")}</bdi>
                  </p>
                </li>
                <li
                  data-at
                  style={at(2100)}
                  className="text-muted-foreground flex items-center justify-center gap-2 text-center text-xs"
                >
                  <Icons.UserCheck
                    aria-hidden
                    className="text-warning size-4 shrink-0"
                  />
                  <span>{t("dashboard:inbox.systemEvents.takeover")}</span>
                </li>
                <li
                  data-at
                  style={at(2700)}
                  className={cn(
                    "ms-auto flex max-w-[88%] flex-col items-end gap-1",
                  )}
                >
                  <span className="text-muted-foreground text-xs font-medium">
                    {t("landing.inbox.thread.staff")}
                  </span>
                  <p className="bg-primary text-primary-foreground rounded-2xl rounded-ee-md px-3.5 py-2">
                    <bdi dir="auto">{t("landing.inbox.thread.reply")}</bdi>
                  </p>
                </li>
              </ol>
            </div>
          </div>
        </ChatStage>

        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <Icons.Info aria-hidden className="size-3.5 shrink-0" />
          {t("landing.example")}
        </p>
      </Container>
    </section>
  );
};
