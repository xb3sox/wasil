import { Icons } from "@workspace/ui-web/icons";

import { claimKey, claims } from "~/config/claims";
import { getTranslation } from "~/lib/i18n";

import { Container, SectionTitle } from "./primitives";

/**
 * Channels (#271, section 8): two wide tiles. The website widget is live (a
 * small site with the launcher open); WhatsApp is shown as what it is, not
 * launched yet: dashed, quiet, labelled "Coming soon", with no demo. Its
 * badge and copy follow the `whatsappLive` claim (`~/config/claims`).
 */
export const Channels = async () => {
  const { t } = await getTranslation({ ns: "marketing" });

  return (
    <section
      id="channels"
      aria-labelledby="channels-title"
      className="scroll-mt-20 py-20 sm:py-28"
    >
      <Container className="flex flex-col gap-10">
        <SectionTitle
          id="channels-title"
          text={t("landing.channels.title")}
          className="reveal max-w-3xl"
        />
        <ul className="grid gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
          <li className="reveal bg-card flex flex-col overflow-hidden rounded-2xl border">
            <div
              aria-hidden
              className="bg-muted/60 relative h-56 overflow-hidden border-b p-5 sm:h-64"
            >
              {/* A sample site: header bar and content lines. */}
              <div className="bg-background flex h-full flex-col gap-3 rounded-lg border p-4 shadow-sm">
                <div className="flex items-center gap-2">
                  <span className="bg-primary/80 size-5 rounded" />
                  <span className="bg-muted h-2.5 w-24 rounded-full" />
                  <span className="bg-muted ms-auto h-2.5 w-12 rounded-full" />
                </div>
                <span className="bg-muted h-3 w-3/4 rounded-full" />
                <span className="bg-muted h-3 w-1/2 rounded-full" />
                <span className="bg-muted/70 h-16 w-full rounded-md" />
              </div>
              {/* The widget, open at the inline-end corner. */}
              <div className="absolute end-8 bottom-6 flex w-52 flex-col items-end gap-2">
                <div className="bg-card w-full rounded-xl border p-3 shadow-lg">
                  <p className="bg-ai text-ai-foreground rounded-lg rounded-es-sm px-2.5 py-1.5 text-xs">
                    {t("landing.features.hosted.greeting")}
                  </p>
                </div>
                <span className="bg-primary text-primary-foreground flex size-11 items-center justify-center rounded-full shadow-lg">
                  <Icons.MessageCircle className="size-5" />
                </span>
              </div>
            </div>
            <div className="flex flex-col gap-2 p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-semibold">
                  {t("landing.channels.website.title")}
                </h3>
                <span className="bg-ai text-ai-foreground rounded-full px-2.5 py-0.5 text-xs font-medium">
                  {t("landing.channels.available")}
                </span>
              </div>
              <p className="text-muted-foreground text-sm text-pretty">
                {t("landing.channels.website.body")}
              </p>
            </div>
          </li>

          <li className="reveal flex flex-col overflow-hidden rounded-2xl border border-dashed">
            <div
              aria-hidden
              className="flex h-56 items-center justify-center border-b border-dashed sm:h-64"
            >
              <span className="text-muted-foreground flex size-16 items-center justify-center rounded-2xl border border-dashed">
                <Icons.MessageCircle className="size-7" />
              </span>
            </div>
            <div className="flex flex-col gap-2 p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-semibold">
                  {t("landing.channels.whatsapp.title")}
                </h3>
                {claims.whatsappLive ? (
                  <span className="bg-ai text-ai-foreground rounded-full px-2.5 py-0.5 text-xs font-medium">
                    {t("landing.channels.available")}
                  </span>
                ) : (
                  <span className="border-warning text-warning rounded-full border px-2.5 py-0.5 text-xs font-medium">
                    {t("landing.channels.soon")}
                  </span>
                )}
              </div>
              <p className="text-muted-foreground text-sm text-pretty">
                {t(
                  claimKey(
                    "landing.channels.whatsapp.body",
                    claims.whatsappLive,
                  ),
                )}
              </p>
            </div>
          </li>
        </ul>
      </Container>
    </section>
  );
};
