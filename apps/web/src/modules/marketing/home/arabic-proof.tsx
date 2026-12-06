import { Icons } from "@workspace/ui-web/icons";

import { getLocale, getTranslation } from "~/lib/i18n";

import { ARABIC_PROOF } from "./arabic-proof-data";
import {
  Container,
  ExampleTag,
  MockFrame,
  SectionTitle,
  SourceChip,
} from "./primitives";

/**
 * Arabic proof (#122): output of the Arabic retrieval eval, not invented
 * copy. The same question in MSA and Saudi dialect, the one passage that
 * answers both (with its source), and a question nothing answers, which is
 * refused and left to the team. Both figures come from one report table
 * (ranking, threshold 0), named in the caption. Figures, set size and run date come from
 * `ARABIC_PROOF` (checked against the fixture and its report in tests).
 * Quoted eval text is Arabic in every locale, so it carries its own lang/dir.
 */
export const ArabicProof = async () => {
  const [locale, { t }] = await Promise.all([
    getLocale(),
    getTranslation({ ns: "marketing" }),
  ]);
  const { answered, unknown, metrics } = ARABIC_PROOF;
  const measuredOn = new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${ARABIC_PROOF.measuredOn}T00:00:00Z`));

  const stats = [
    {
      key: "dialect",
      value: `${metrics.dialectRecall.percent}%`,
      n: metrics.dialectRecall.n,
    },
    {
      key: "arabic",
      value: `${metrics.arabicRecall.percent}%`,
      n: metrics.arabicRecall.n,
    },
  ] as const;

  return (
    <section
      id="arabic-proof"
      aria-labelledby="arabic-proof-title"
      className="scroll-mt-20 py-20 sm:py-28"
    >
      <Container className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
        <div className="reveal flex max-w-xl flex-col gap-5">
          <SectionTitle
            id="arabic-proof-title"
            text={t("landing.arabicProof.title")}
          />
          <p className="text-muted-foreground text-base text-pretty sm:text-lg">
            {t("landing.arabicProof.body")}
          </p>
          <dl className="grid grid-cols-2 gap-4">
            {stats.map(({ key, value, n }) => (
              <div key={key} className="flex flex-col gap-1 border-s-2 ps-3">
                <dt className="text-muted-foreground order-2 text-sm text-pretty">
                  {t(`landing.arabicProof.stats.${key}`, { n })}
                </dt>
                <dd className="font-heading order-1 text-3xl font-semibold tabular-nums">
                  <bdi>{value}</bdi>
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-muted-foreground text-sm text-pretty">
            {t("landing.arabicProof.set", {
              questions: ARABIC_PROOF.questions,
              passages: ARABIC_PROOF.passages,
              // Isolated so the Latin id keeps its order inside Arabic text.
              version: `\u2068${ARABIC_PROOF.setVersion}\u2069`,
            })}{" "}
            <time dateTime={ARABIC_PROOF.measuredOn}>
              {t("landing.arabicProof.measuredOn", { date: measuredOn })}
            </time>
          </p>
        </div>

        <figure className="reveal flex flex-col gap-3">
          <MockFrame label={t("landing.arabicProof.mockLabel")}>
            <div className="flex flex-col gap-4 p-4 sm:p-6">
              <ul className="flex flex-col gap-2">
                {(["msa", "dialect"] as const).map((key) => (
                  <li key={key} className="flex flex-col gap-1">
                    <span className="text-muted-foreground text-xs">
                      {t(`landing.arabicProof.ask.${key}`)}
                    </span>
                    <p
                      lang="ar"
                      dir="rtl"
                      className="bg-muted w-fit max-w-full rounded-2xl px-3 py-2 text-sm"
                    >
                      {answered[key].text}
                    </p>
                  </li>
                ))}
              </ul>

              <div className="flex flex-col gap-2 rounded-xl border p-3">
                <span className="text-muted-foreground text-xs">
                  {t("landing.arabicProof.passage")}
                </span>
                <blockquote lang="ar" dir="rtl" className="text-sm text-pretty">
                  {answered.source.content}
                </blockquote>
                <SourceChip
                  label={t("landing.demo.source")}
                  name={answered.source.heading}
                />
              </div>

              <div className="flex flex-col gap-2 border-t pt-4">
                <span className="text-muted-foreground text-xs">
                  {t("landing.arabicProof.ask.unknown")}
                </span>
                <p
                  lang="ar"
                  dir="rtl"
                  className="bg-muted w-fit max-w-full rounded-2xl px-3 py-2 text-sm"
                >
                  {unknown.text}
                </p>
                <p className="flex items-start gap-1.5 text-sm text-pretty">
                  <Icons.MessageCircleQuestion
                    aria-hidden
                    className="text-primary mt-0.5 size-4 shrink-0"
                  />
                  {t("landing.arabicProof.handoff")}
                </p>
              </div>
            </div>
          </MockFrame>
          <figcaption className="text-muted-foreground flex flex-col gap-2 text-sm text-pretty">
            <ExampleTag>{t("landing.arabicProof.sample")}</ExampleTag>
            {t("landing.arabicProof.caption", {
              threshold: metrics.threshold,
            })}
          </figcaption>
        </figure>
      </Container>
    </section>
  );
};
