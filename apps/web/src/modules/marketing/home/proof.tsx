import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";
import { Marker, MarkerContent, MarkerIcon } from "@workspace/ui-web/marker";

import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";

import {
  CheckList,
  Container,
  ExampleTag,
  MockFrame,
  SectionIntro,
  SourceChip,
} from "./primitives";

import type { ReactNode } from "react";

/** Two columns on desktop: the claim and the product evidence for it. */
const ProofSection = ({
  id,
  intro,
  visual,
  flip = false,
  className,
}: {
  id: string;
  intro: ReactNode;
  visual: ReactNode;
  flip?: boolean;
  className?: string;
}) => (
  <section
    id={id}
    aria-labelledby={`${id}-title`}
    className={cn("scroll-mt-20 py-16 sm:py-24", className)}
  >
    <Container className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-16">
      <div className="flex flex-col gap-8">{intro}</div>
      <div className={cn(flip && "lg:order-first")}>{visual}</div>
    </Container>
  </section>
);

export const Grounded = async () => {
  const { t } = await getTranslation({ ns: "marketing" });
  const sources = [
    { icon: Icons.Globe2, name: t("landing.grounded.sources.site") },
    { icon: Icons.BookOpen, name: t("landing.grounded.sources.shipping") },
    { icon: Icons.BookOpen, name: t("landing.grounded.sources.faq") },
  ];

  return (
    <ProofSection
      id="grounded"
      intro={
        <>
          <SectionIntro
            id="grounded-title"
            eyebrow={t("landing.grounded.eyebrow")}
            title={t("landing.grounded.title")}
            body={t("landing.grounded.body")}
          />
          <CheckList
            items={[
              t("landing.grounded.points.source"),
              t("landing.grounded.points.refuse"),
              t("landing.grounded.points.control"),
            ]}
          />
        </>
      }
      visual={
        <MockFrame label={t("landing.grounded.panel")} className="shadow-sm">
          <div className="flex items-center justify-between border-b px-5 py-3">
            <p className="text-sm font-semibold">
              {t("landing.grounded.panel")}
            </p>
            <ExampleTag>{t("landing.example")}</ExampleTag>
          </div>
          <ul className="divide-y">
            {sources.map(({ icon: Icon, name }) => (
              <li key={name} className="flex items-center gap-3 px-5 py-3.5">
                <span className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-lg">
                  <Icon aria-hidden className="text-muted-foreground size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {name}
                </span>
                <span className="text-success inline-flex items-center gap-1 text-xs font-medium">
                  <Icons.CircleCheck aria-hidden className="size-3.5" />
                  {t("landing.grounded.ready")}
                </span>
              </li>
            ))}
          </ul>
          <div className="bg-muted/50 flex flex-col gap-2 border-t px-5 py-4">
            <p
              dir="auto"
              className="bg-ai text-ai-foreground w-fit max-w-[92%] rounded-xl px-3 py-2 text-sm"
            >
              {t("landing.demo.a2")}
            </p>
          </div>
        </MockFrame>
      }
    />
  );
};

export const ArabicFirst = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <ProofSection
      id="arabic"
      flip
      className="bg-muted/40 border-y"
      intro={
        <>
          <SectionIntro
            id="arabic-title"
            eyebrow={t("landing.arabic.eyebrow")}
            title={t("landing.arabic.title")}
            body={t("landing.arabic.body")}
          />
          <ul className="flex flex-wrap gap-2">
            {[
              t("landing.arabic.traits.rtl"),
              t("landing.arabic.traits.bilingual"),
              t("landing.arabic.traits.dark"),
            ].map((trait) => (
              <li
                key={trait}
                className="bg-card rounded-full border px-3 py-1 text-sm"
              >
                {trait}
              </li>
            ))}
          </ul>
        </>
      }
      visual={
        <figure className="flex flex-col gap-3">
          <MockFrame label={t("landing.example")}>
            <div
              lang="ar"
              dir="rtl"
              className="flex flex-col gap-4 px-5 py-6 text-start leading-[1.8]"
            >
              <p className="bg-secondary text-secondary-foreground ms-auto w-fit max-w-[85%] rounded-xl px-4 py-2.5 text-base">
                {t("landing.arabic.q")}
              </p>
              <div className="flex max-w-[92%] flex-col gap-2">
                <p className="bg-ai text-ai-foreground w-fit rounded-xl px-4 py-2.5 text-base">
                  {t("landing.arabic.a")}
                </p>
                <SourceChip
                  label={t("landing.arabic.sourceLabel")}
                  name={t("landing.arabic.sourceName")}
                />
              </div>
            </div>
          </MockFrame>
          <figcaption className="flex flex-col gap-2">
            <ExampleTag>{t("landing.example")}</ExampleTag>
            <span className="text-muted-foreground text-sm text-pretty">
              {t("landing.arabic.gloss")}
            </span>
          </figcaption>
        </figure>
      }
    />
  );
};

export const SharedInbox = async () => {
  const { t } = await getTranslation({ ns: ["marketing", "dashboard"] });
  const rows = [
    {
      key: "one",
      state: t("dashboard:inbox.handling.human"),
      active: true,
    },
    {
      key: "two",
      state: t("dashboard:inbox.handling.ai"),
      active: false,
    },
    {
      key: "three",
      state: t("dashboard:inbox.handling.closed"),
      active: false,
    },
  ] as const;

  return (
    <ProofSection
      id="inbox"
      intro={
        <SectionIntro
          id="inbox-title"
          eyebrow={t("landing.inbox.eyebrow")}
          title={t("landing.inbox.title")}
          body={t("landing.inbox.body")}
        />
      }
      visual={
        <MockFrame
          label={t("landing.inbox.mockLabel")}
          className="grid sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]"
        >
          <div className="hidden border-e sm:block">
            <p className="text-muted-foreground border-b px-4 py-3 text-xs font-semibold">
              {t("landing.inbox.list")}
            </p>
            <ul>
              {rows.map((row) => (
                <li
                  key={row.key}
                  className={cn(
                    "flex flex-col gap-1 border-b px-4 py-3",
                    row.active && "bg-accent text-accent-foreground",
                  )}
                >
                  <span className="flex items-center justify-between gap-2 text-sm font-medium">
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
            <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
              <span className="min-w-0 truncate text-sm font-semibold">
                {t("landing.inbox.rows.one.name")}
                <span className="text-muted-foreground ms-2 text-xs font-normal">
                  {t("dashboard:inbox.channels.widget")}
                </span>
              </span>
              <span className="border-input bg-background inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium">
                <Icons.Bot aria-hidden className="size-3.5" />
                {t("dashboard:inbox.actions.resumeAi")}
              </span>
            </div>
            <div className="flex flex-col gap-3 px-4 py-5 text-sm">
              <p
                dir="auto"
                className="bg-secondary text-secondary-foreground w-fit max-w-[88%] rounded-xl px-3 py-2"
              >
                {t("landing.inbox.thread.q")}
              </p>
              <Marker className="justify-center text-xs">
                <MarkerIcon>
                  <Icons.UserCheck className="text-warning" />
                </MarkerIcon>
                <MarkerContent className="text-center">
                  {t("dashboard:inbox.systemEvents.takeover")}
                </MarkerContent>
              </Marker>
              <div className="ms-auto flex max-w-[88%] flex-col items-end gap-1">
                <span className="text-muted-foreground text-xs font-medium">
                  {t("landing.inbox.thread.staff")}
                </span>
                <p
                  dir="auto"
                  className="bg-primary text-primary-foreground rounded-xl px-3 py-2"
                >
                  {t("landing.inbox.thread.reply")}
                </p>
              </div>
            </div>
          </div>
        </MockFrame>
      }
    />
  );
};

export const LeadsAndAppointments = async () => {
  const { t } = await getTranslation({ ns: ["marketing", "dashboard"] });

  return (
    <ProofSection
      id="leads"
      flip
      className="bg-muted/40 border-y"
      intro={
        <SectionIntro
          id="leads-title"
          eyebrow={t("landing.leads.eyebrow")}
          title={t("landing.leads.title")}
          body={t("landing.leads.body")}
        />
      }
      visual={
        <div
          role="group"
          aria-label={t("landing.leads.mockLabel")}
          className="grid gap-4 sm:grid-cols-2"
        >
          <div className="bg-card flex flex-col gap-4 rounded-xl border p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <Icons.UserRoundPlus
                  aria-hidden
                  className="text-primary size-4"
                />
                {t("landing.leads.lead.title")}
              </span>
              <span className="bg-ai text-ai-foreground rounded-full px-2 py-0.5 text-xs font-medium">
                {t("dashboard:leads.status.new")}
              </span>
            </div>
            <dl className="grid gap-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">
                  {t("dashboard:leads.fields.name")}
                </dt>
                <dd className="font-medium">{t("landing.leads.lead.name")}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">
                  {t("dashboard:leads.fields.phone")}
                </dt>
                <dd dir="ltr" className="font-mono text-xs leading-5">
                  {t("landing.leads.lead.phone")}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">
                  {t("dashboard:leads.fields.interest")}
                </dt>
                <dd className="font-medium">
                  {t("landing.leads.lead.interest")}
                </dd>
              </div>
            </dl>
            <p className="text-muted-foreground flex items-center gap-1.5 border-t pt-3 text-xs">
              <Icons.MessageCircle aria-hidden className="size-3.5" />
              {t("landing.leads.lead.from")}
            </p>
          </div>

          <div className="bg-card flex flex-col gap-4 rounded-xl border p-5 shadow-sm sm:mt-10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <Icons.Calendar aria-hidden className="text-primary size-4" />
                {t("landing.leads.appointment.title")}
              </span>
              <span className="border-warning text-warning rounded-full border px-2 py-0.5 text-xs font-medium">
                {t("dashboard:appointments.status.requested")}
              </span>
            </div>
            <p className="text-xl font-semibold whitespace-nowrap tabular-nums">
              {t("landing.leads.appointment.when")}
            </p>
            <p className="text-muted-foreground text-sm">
              {t("landing.leads.appointment.service")}
              {" · "}
              {t("landing.leads.lead.name")}
            </p>
          </div>
          <ExampleTag className="sm:col-span-2">
            {t("landing.example")}
          </ExampleTag>
        </div>
      }
    />
  );
};

export const Channels = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  const cards = [
    {
      icon: Icons.MonitorSmartphone,
      title: t("landing.channels.website.title"),
      body: t("landing.channels.website.body"),
      status: { label: t("landing.channels.available"), live: true },
    },
    {
      icon: Icons.MessageCircle,
      title: t("landing.channels.whatsapp.title"),
      body: t("landing.channels.whatsapp.body"),
      status: { label: t("landing.channels.soon"), live: false },
    },
    {
      icon: Icons.Eye,
      title: t("landing.channels.publish.title"),
      body: t("landing.channels.publish.body"),
    },
    {
      icon: Icons.Lock,
      title: t("landing.channels.data.title"),
      body: t("landing.channels.data.body"),
      link: {
        href: pathsConfig.marketing.legal("privacy-policy"),
        label: t("landing.channels.data.link"),
      },
    },
  ];

  return (
    <section
      id="channels"
      aria-labelledby="channels-title"
      className="scroll-mt-20 py-16 sm:py-24"
    >
      <Container className="flex flex-col gap-12">
        <SectionIntro
          id="channels-title"
          eyebrow={t("landing.channels.eyebrow")}
          title={t("landing.channels.title")}
        />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map(({ icon: Icon, title, body, status, link }) => (
            <li
              key={title}
              className="bg-card flex flex-col gap-3 rounded-xl border p-5 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="bg-muted flex size-10 items-center justify-center rounded-lg">
                  <Icon aria-hidden className="size-5" />
                </span>
                {status ? (
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-xs font-medium",
                      status.live
                        ? "bg-ai text-ai-foreground"
                        : "border-warning text-warning border",
                    )}
                  >
                    {status.label}
                  </span>
                ) : null}
              </div>
              <h3 className="text-lg font-semibold">{title}</h3>
              <p className="text-muted-foreground text-sm text-pretty">
                {body}
              </p>
              {link ? (
                <TurboLink
                  href={link.href}
                  className="text-primary mt-auto inline-flex w-fit items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"
                >
                  {link.label}
                  <Icons.ArrowRight
                    aria-hidden
                    className="size-4 rtl:-scale-x-100"
                  />
                </TurboLink>
              ) : null}
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
};
