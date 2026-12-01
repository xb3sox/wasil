import { Icons } from "@workspace/ui-web/icons";

import { getTranslation } from "~/lib/i18n";

import { ChatStage } from "./chat-stage";
import { Agent, at, Customer } from "./hero-demo";
import { Container, ExampleTag, SectionTitle, Stage } from "./primitives";

/**
 * Leads and appointment requests (#271, section 6). The saffron stage sits on
 * the inline start: a visitor books in chat, then the lead and the
 * appointment request appear as the cards your team sees. Text on the end
 * side. Plays once in view; the HTML is the final state.
 */
export const Leads = async () => {
  const { t } = await getTranslation({ ns: ["marketing", "dashboard"] });
  const customer = t("landing.demo.customer");
  const agent = t("landing.demo.aiChip");

  return (
    <section
      id="leads"
      aria-labelledby="leads-title"
      className="scroll-mt-20 py-20 sm:py-28"
    >
      <Container className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-16">
        <div className="reveal flex flex-col gap-5 lg:order-last">
          <SectionTitle id="leads-title" text={t("landing.leads.title")} />
          <p className="text-muted-foreground text-base text-pretty sm:text-lg">
            {t("landing.leads.body")}
          </p>
          <ExampleTag>{t("landing.example")}</ExampleTag>
        </div>

        <ChatStage trigger="view">
          <Stage
            tone="saffron"
            role="group"
            aria-label={t("landing.leads.mockLabel")}
            className="flex flex-col gap-3 p-3 sm:gap-4 sm:p-8"
          >
            <div className="bg-card text-card-foreground rounded-xl p-4 shadow-lg sm:p-5">
              <ol className="flex flex-col gap-3">
                <Customer
                  label={customer}
                  text={t("landing.leads.chat.q")}
                  ms={0}
                />
                <Agent
                  label={agent}
                  thinking={t("landing.demo.thinking")}
                  text={t("landing.leads.chat.a")}
                  ms={400}
                />
              </ol>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
              <div
                data-at
                style={at(1900)}
                className="bg-card text-card-foreground flex flex-col gap-4 rounded-xl p-4 shadow-lg sm:p-5"
              >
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
                    <dd className="font-medium">
                      {t("landing.leads.lead.name")}
                    </dd>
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

              <div
                data-at
                style={at(2300)}
                className="bg-card text-card-foreground flex flex-col gap-3 rounded-xl p-4 shadow-lg sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <Icons.Calendar
                      aria-hidden
                      className="text-primary size-4"
                    />
                    {t("landing.leads.appointment.title")}
                  </span>
                  <span className="border-warning text-warning rounded-full border px-2 py-0.5 text-xs font-medium">
                    {t("dashboard:appointments.status.requested")}
                  </span>
                </div>
                <p className="font-heading text-xl font-semibold whitespace-nowrap tabular-nums">
                  {t("landing.leads.appointment.when")}
                </p>
                <p className="text-muted-foreground text-sm">
                  {t("landing.leads.appointment.service")}
                  {" · "}
                  {t("landing.leads.lead.name")}
                </p>
              </div>
            </div>
          </Stage>
        </ChatStage>
      </Container>
    </section>
  );
};
