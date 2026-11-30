import { Icons } from "@workspace/ui-web/icons";

import { appConfig } from "~/config/app";
import { getTranslation } from "~/lib/i18n";
import { buildEmbedSnippet } from "~/modules/agents/lib/deploy";

import { Container, SectionIntro, SourceChip } from "./primitives";

import type { ReactNode } from "react";

const SAMPLE_SITE = "https://example.sa";
const SAMPLE_AGENT_ID = "agt_your_agent";

const StepCard = ({
  label,
  title,
  description,
  children,
}: {
  label: string;
  title: string;
  description: string;
  children: ReactNode;
}) => (
  <li className="bg-card flex flex-col overflow-hidden rounded-xl border shadow-sm">
    <div
      aria-hidden
      className="bg-muted/60 flex min-h-40 flex-col justify-center gap-3 border-b p-5"
    >
      {children}
    </div>
    <div className="flex flex-col gap-2 p-5 sm:p-6">
      <p className="text-primary text-sm font-semibold tabular-nums">{label}</p>
      <h3 className="text-xl font-semibold">{title}</h3>
      <p className="text-muted-foreground text-pretty">{description}</p>
    </div>
  </li>
);

export const HowItWorks = async () => {
  const { t } = await getTranslation({ ns: "marketing" });
  const snippet = buildEmbedSnippet(
    appConfig.url.replace(/\/+$/, ""),
    SAMPLE_AGENT_ID,
  );

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-title"
      className="bg-card/40 scroll-mt-20 border-y py-16 sm:py-24"
    >
      <Container className="flex flex-col gap-12">
        <SectionIntro
          id="how-title"
          eyebrow={t("landing.how.eyebrow")}
          title={t("landing.how.title")}
          body={t("landing.how.subtitle")}
        />
        <ol className="grid gap-6 md:grid-cols-3">
          <StepCard
            label={t("landing.how.stepLabel", { step: 1 })}
            title={t("landing.how.steps.paste.title")}
            description={t("landing.how.steps.paste.description")}
          >
            <span className="text-muted-foreground text-xs font-medium">
              {t("landing.how.steps.paste.field")}
            </span>
            <span className="bg-background flex h-10 items-center gap-2 rounded-lg border px-3 text-sm">
              <Icons.Globe2 className="text-muted-foreground size-4 shrink-0" />
              <span dir="ltr" className="font-mono text-sm">
                {SAMPLE_SITE}
              </span>
            </span>
            <span className="text-muted-foreground flex items-center gap-2 text-xs">
              <Icons.Loader className="text-primary size-3.5" />
              {t("landing.how.steps.paste.reading")}
            </span>
          </StepCard>

          <StepCard
            label={t("landing.how.stepLabel", { step: 2 })}
            title={t("landing.how.steps.preview.title")}
            description={t("landing.how.steps.preview.description")}
          >
            <span className="bg-secondary text-secondary-foreground ms-auto w-fit max-w-[85%] rounded-xl px-3 py-2 text-sm">
              {t("landing.how.steps.preview.q")}
            </span>
            <span className="bg-ai text-ai-foreground w-fit max-w-[90%] rounded-xl px-3 py-2 text-sm">
              {t("landing.how.steps.preview.a")}
            </span>
            <SourceChip
              label={t("landing.demo.source")}
              name={t("landing.demo.sourceName")}
            />
          </StepCard>

          <StepCard
            label={t("landing.how.stepLabel", { step: 3 })}
            title={t("landing.how.steps.embed.title")}
            description={t("landing.how.steps.embed.description")}
          >
            <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
              <Icons.Code className="size-3.5" />
              {t("landing.how.steps.embed.codeLabel")}
            </span>
            <pre
              dir="ltr"
              className="bg-background text-2xs rounded-lg border p-3 text-start font-mono leading-relaxed break-all whitespace-pre-wrap"
            >
              <code>{snippet}</code>
            </pre>
          </StepCard>
        </ol>
      </Container>
    </section>
  );
};
