import { ConsentDialog, ConsentRoot } from "@c15t/nextjs";
import { resolveConsent } from "@c15t/nextjs/server";

import { getConsentMessages } from "~/lib/consent-messages";

import { LazyConsentBanner } from "./consent-banner";

interface ConsentProviderProps {
  readonly children: React.ReactNode;
  readonly locale: string;
}

export const ConsentProvider = async ({
  children,
  locale,
}: ConsentProviderProps) => {
  return (
    <ConsentRoot
      state={resolveConsent({ language: locale })}
      options={{
        // ConsentRoot merges options shallowly, so this i18n replaces the one
        // in c15t.config.ts: pass the messages or the banner stays English.
        // Only the active locale's bundle, to keep the other out of the payload.
        i18n: {
          locale,
          detectBrowserLanguage: false,
          messages: getConsentMessages(locale),
        },
      }}
    >
      {children}
      <LazyConsentBanner />
      <ConsentDialog
        hideBranding
        legalLinks={["privacyPolicy", "cookiePolicy"]}
      />
    </ConsentRoot>
  );
};
