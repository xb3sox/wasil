import { SocialProvider } from "../types";

/** The server env keys holding each provider's OAuth app. */
const CREDENTIAL_KEYS = {
  [SocialProvider.APPLE]: ["APPLE_CLIENT_ID", "APPLE_CLIENT_SECRET"],
  [SocialProvider.GOOGLE]: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  [SocialProvider.GITHUB]: ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"],
} as const satisfies Record<SocialProvider, readonly [string, string]>;

type CredentialKey = (typeof CREDENTIAL_KEYS)[SocialProvider][number];

export type SocialCredentials = Partial<Record<CredentialKey, string>>;

/** Blank or a `.env.example` placeholder such as `<your-…>`. */
const isSet = (value: string | undefined): boolean => {
  const trimmed = value?.trim() ?? "";
  return trimmed !== "" && !trimmed.startsWith("<");
};

/**
 * The providers that can actually sign someone in: both the client id and
 * the secret are set. Unset ones are hidden instead of failing on click.
 */
export const getConfiguredSocialProviders = (
  providers: readonly SocialProvider[],
  credentials: SocialCredentials,
): SocialProvider[] =>
  providers.filter((provider) =>
    CREDENTIAL_KEYS[provider].every((key) => isSet(credentials[key])),
  );
