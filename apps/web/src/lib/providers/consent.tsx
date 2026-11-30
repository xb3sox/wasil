import { ConsentBanner, ConsentDialog, ConsentRoot } from "@c15t/nextjs";
import { resolveConsent } from "@c15t/nextjs/server";

import { getLanguageDirection } from "@workspace/i18n";

import { getConsentMessages } from "~/lib/consent-messages";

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
      <ConsentBanner
        hideBranding
        legalLinks={["privacyPolicy", "cookiePolicy"]}
        layout={["customize", ["reject", "accept"]]}
        // Inline-end corner: forms (auth, settings) sit at inline-start, so
        // the card lands on the auth image column instead of the submit button.
        // An explicit position is never mirrored by c15t, so pick it per dir.
        position={
          getLanguageDirection(locale) === "rtl"
            ? "bottom-left"
            : "bottom-right"
        }
      />
      <ConsentDialog
        hideBranding
        legalLinks={["privacyPolicy", "cookiePolicy"]}
      />
    </ConsentRoot>
  );
};
