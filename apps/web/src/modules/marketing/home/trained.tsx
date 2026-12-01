import { Icons } from "@workspace/ui-web/icons";

import { appConfig } from "~/config/app";
import { getTranslation } from "~/lib/i18n";
import { buildEmbedSnippet } from "~/modules/agents/lib/deploy";

import { ChatStage } from "./chat-stage";
import { Agent, at, Customer } from "./hero-demo";
import {
  Container,
  ExampleTag,
  SectionTitle,
  SourceChip,
  Stage,
} from "./primitives";

const SAMPLE_SITE = "https://example.sa";
const SAMPLE_AGENT_ID = "agt_your_agent";

const SOURCES = [
  { key: "site", icon: Icons.Globe2, ms: 150 },
  { key: "shipping", icon: Icons.FileText, ms: 450 },
  { key: "faq", icon: Icons.FileText, ms: 750 },
] as const;

/**
 * Trained on your content (#271, section 4; the "how it works" target).
 * Heading and lede across the top, then one indigo stage with a mosaic of
 * the real product surfaces: the sources being read, a preview answer with
 * its source and an honest "could not verify", and the one-line embed.
 * The three steps sit under the stage as a numbered row (the order is the
 * information). The scene plays once in view; the HTML is its final state.
 */
export const Trained = async () => {
  const { t } = await getTranslation({ ns: "marketing" });
  const customer = t("landing.demo.customer");
  const agent = t("landing.demo.aiChip");
  const thinking = t("landing.demo.thinking");
  const snippet = buildEmbedSnippet(
    appConfig.url.replace(/\/+$/, ""),
    SAMPLE_AGENT_ID,
  );

  const steps = ["paste", "preview", "embed"] as const;

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-title"
      className="scroll-mt-20 py-20 sm:py-28"
    >
      <Container className="flex flex-col gap-10 sm:gap-14">
        <div className="reveal grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] lg:items-end lg:gap-16">
          <SectionTitle id="how-title" text={t("landing.trained.title")} />
          <p className="text-muted-foreground max-w-xl text-base text-pretty sm:text-lg">
            {t("landing.trained.body")}
          </p>
        </div>

        <ChatStage trigger="view">
          <Stage className="p-3 sm:p-8 lg:p-12">
            <div className="grid gap-3 sm:gap-4 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-5">
              {/* Sources being read. */}
              <div
                role="group"
                aria-label={t("landing.grounded.panel")}
                className="bg-card text-card-foreground flex flex-col gap-4 rounded-xl p-4 shadow-lg sm:p-5"
              >
                <div className="flex flex-col gap-1.5">
                  <span className="text-muted-foreground text-xs font-medium">
                    {t("landing.how.steps.paste.field")}
                  </span>
                  <span className="bg-background flex h-10 items-center gap-2 rounded-md border px-3">
                    <Icons.Globe2
                      aria-hidden
                      className="text-muted-foreground size-4 shrink-0"
                    />
                    <span dir="ltr" className="truncate font-mono text-sm">
                      {SAMPLE_SITE}
                    </span>
                  </span>
                </div>
                <p className="text-sm font-semibold">
                  {t("landing.grounded.panel")}
                </p>
                <ul className="flex flex-col gap-3">
                  {SOURCES.map(({ key, icon: Icon, ms }) => (
                    <li key={key} className="flex flex-col gap-1.5">
                      <span className="flex items-center gap-2.5 text-sm">
                        <span className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-md">
                          <Icon
                            aria-hidden
                            className="text-muted-foreground size-4"
                          />
                        </span>
                        <span className="min-w-0 flex-1 truncate font-medium">
                          {t(`landing.grounded.sources.${key}`)}
                        </span>
                        <span
                          data-at
                          style={at(ms + 900)}
                          className="text-success inline-flex shrink-0 items-center gap-1 text-xs font-medium"
                        >
                          <Icons.CircleCheck aria-hidden className="size-3.5" />
                          {t("landing.grounded.ready")}
                        </span>
                      </span>
                      <span
                        aria-hidden
                        className="bg-muted h-1 overflow-hidden rounded-full"
                      >
                        <span
                          data-fill
                          style={at(ms)}
                          className="bg-primary block h-full w-full rounded-full"
                        />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex min-w-0 flex-col gap-3 sm:gap-4 lg:gap-5">
                {/* Preview: one grounded answer, one honest refusal. */}
                <div
                  role="group"
                  aria-label={t("landing.trained.previewLabel")}
                  className="bg-card text-card-foreground rounded-xl p-4 shadow-lg sm:p-5"
                >
                  <ol className="flex flex-col gap-3">
                    <Customer
                      label={customer}
                      text={t("landing.how.steps.preview.q")}
                      ms={1500}
                    />
                    <Agent
                      label={agent}
                      thinking={thinking}
                      text={t("landing.how.steps.preview.a")}
                      ms={1800}
                    >
                      <span
                        data-at
                        style={at(2900)}
                        className="ms-1 inline-flex"
                      >
                        <SourceChip
                          label={t("landing.demo.source")}
                          name={t("landing.grounded.sources.shipping")}
                        />
                      </span>
                    </Agent>
                    <Customer
                      label={customer}
                      text={t("landing.trained.unsureQ")}
                      ms={3200}
                    />
                    <Agent
                      label={agent}
                      thinking={thinking}
                      text={t("landing.demo.a2")}
                      ms={3500}
                    />
                  </ol>
                </div>

                {/* The one line to paste. */}
                <div
                  data-at
                  style={at(4300)}
                  className="bg-card text-card-foreground flex flex-col gap-2 rounded-xl p-4 shadow-lg sm:p-5"
                >
                  <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
                    <Icons.Code aria-hidden className="size-3.5" />
                    {t("landing.how.steps.embed.codeLabel")}
                  </span>
                  <pre
                    dir="ltr"
                    className="bg-muted text-2xs rounded-md p-3 text-start font-mono leading-relaxed break-all whitespace-pre-wrap"
                  >
                    <code>{snippet}</code>
                  </pre>
                </div>
              </div>
            </div>
          </Stage>
        </ChatStage>

        <ol className="bg-border grid gap-px overflow-hidden rounded-xl border md:grid-cols-3">
          {steps.map((key, index) => (
            <li key={key} className="bg-background flex gap-4 p-5 sm:p-6">
              <span
                aria-hidden
                className="font-heading text-primary text-3xl leading-none font-semibold tabular-nums"
              >
                {index + 1}
              </span>
              <div className="flex flex-col gap-1.5">
                <h3 className="text-base font-semibold">
                  <span className="sr-only">
                    {t("landing.how.stepLabel", { step: index + 1 })}:{" "}
                  </span>
                  {t(`landing.how.steps.${key}.title`)}
                </h3>
                <p className="text-muted-foreground text-sm text-pretty">
                  {t(`landing.how.steps.${key}.description`)}
                </p>
              </div>
            </li>
          ))}
        </ol>
        <ExampleTag className="-mt-4 sm:-mt-8">
          {t("landing.example")}
        </ExampleTag>
      </Container>
    </section>
  );
};
