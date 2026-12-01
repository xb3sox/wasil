import { Icons } from "@workspace/ui-web/icons";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui-web/tabs";

import { getTranslation } from "~/lib/i18n";

import { ChatStage } from "./chat-stage";
import { Agent, at, Customer } from "./hero-demo";
import { Container, SectionTitle, SourceChip } from "./primitives";

const DIALECTS = ["gulf", "levant", "egypt", "msa"] as const;

/**
 * Dialect tabs (#271, section 3), the chat on a saffron stage: the same
 * customer question typed in four
 * dialects, and the one answer the agent gives from the same source. The
 * questions vary; the answer does not (the agent answers in clear Arabic, it
 * does not imitate the dialect). Each panel replays its small chat when it
 * opens or scrolls into view; the tabs are Base UI (keyboard: arrows).
 */
export const Dialects = async () => {
  const { t } = await getTranslation({ ns: "marketing" });
  const customer = t("landing.demo.customer");
  const agent = t("landing.demo.aiChip");

  return (
    <section
      id="arabic"
      aria-labelledby="arabic-title"
      className="bg-muted/40 scroll-mt-20 border-y py-20 sm:py-28"
    >
      <Container className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
        <div className="reveal flex max-w-xl flex-col gap-5 lg:sticky lg:top-28">
          <SectionTitle id="arabic-title" text={t("landing.dialects.title")} />
          <p className="text-muted-foreground text-base text-pretty sm:text-lg">
            {t("landing.dialects.body")}
          </p>
        </div>

        <Tabs defaultValue="gulf" className="gap-4">
          <TabsList
            variant="line"
            aria-label={t("landing.dialects.tabsLabel")}
            className="w-full [scrollbar-width:none] justify-start overflow-x-auto overflow-y-hidden"
          >
            {DIALECTS.map((id) => (
              <TabsTrigger key={id} value={id}>
                {t(`landing.dialects.names.${id}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          {DIALECTS.map((id) => (
            <TabsContent key={id} value={id}>
              <ChatStage
                trigger="view"
                className="stage stage-saffron rounded-2xl p-3 sm:p-8"
              >
                <div
                  role="group"
                  aria-label={t("landing.dialects.panelLabel", {
                    dialect: t(`landing.dialects.names.${id}`),
                  })}
                  className="bg-card text-card-foreground rounded-xl p-4 shadow-lg sm:p-6"
                >
                  <ol className="flex flex-col gap-3">
                    <Customer
                      label={customer}
                      text={t(`landing.dialects.q.${id}`)}
                      ms={0}
                      lang="ar"
                    />
                    <Agent
                      label={agent}
                      thinking={t("landing.demo.thinking")}
                      text={t("landing.dialects.a")}
                      ms={350}
                      lang="ar"
                    >
                      <span
                        data-at
                        style={at(1500)}
                        className="ms-1 inline-flex"
                      >
                        <SourceChip
                          label={t("landing.demo.source")}
                          name={t("landing.demo.sourceName")}
                        />
                      </span>
                    </Agent>
                  </ol>
                </div>
              </ChatStage>
            </TabsContent>
          ))}
          <p className="text-muted-foreground flex items-start gap-1.5 text-sm text-pretty">
            <Icons.Info aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t("landing.dialects.gloss")}
          </p>
        </Tabs>
      </Container>
    </section>
  );
};
