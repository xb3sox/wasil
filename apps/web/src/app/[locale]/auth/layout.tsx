import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { noindexMetadata } from "~/lib/metadata";
import { APP_NAMESPACES } from "~/lib/providers/namespaces";
import { SegmentTranslations } from "~/lib/providers/translations";
import { AuthChatVignette } from "~/modules/auth/layout/chat-vignette";
import { TurboLink } from "~/modules/common/turbo-link";

/** Private area: never indexed (also disallowed in robots.txt). */
export const metadata = noindexMetadata;

export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { t } = await getTranslation({ ns: "common" });

  return (
    <SegmentTranslations namespaces={APP_NAMESPACES}>
      <main
        className="grid w-full flex-1 lg:grid-cols-2"
        data-consent-placement="auth"
      >
        <section className="flex h-full flex-col items-center justify-center p-6 lg:p-10">
          <header className="-mt-1 mb-auto flex self-start justify-self-start">
            <TurboLink
              href={pathsConfig.index}
              className="flex shrink-0 items-center gap-3"
              aria-label={t("home")}
            >
              <Icons.Logo className="text-primary h-8" />
              <Icons.LogoText className="text-foreground h-4" />
            </TurboLink>
          </header>
          <div className="mt-16 mb-auto flex w-full max-w-md flex-col gap-6 pb-16">
            {children}
          </div>
        </section>

        <aside className="bg-muted/60 hidden flex-col items-center border-s p-10 pt-24 lg:flex">
          <AuthChatVignette />
        </aside>
      </main>
    </SegmentTranslations>
  );
}
