import { describe, expect, it } from "vitest";

import { SocialProvider } from "../../types";
import { getConfiguredSocialProviders } from "../social";

const ALL = [
  SocialProvider.APPLE,
  SocialProvider.GOOGLE,
  SocialProvider.GITHUB,
] as const;

describe("getConfiguredSocialProviders", () => {
  it("keeps only providers with both a client id and a secret", () => {
    expect(
      getConfiguredSocialProviders(ALL, {
        GOOGLE_CLIENT_ID: "id",
        GOOGLE_CLIENT_SECRET: "secret",
        GITHUB_CLIENT_ID: "id",
        GITHUB_CLIENT_SECRET: "",
      }),
    ).toEqual([SocialProvider.GOOGLE]);
  });

  it("hides every provider when none is configured", () => {
    expect(getConfiguredSocialProviders(ALL, {})).toEqual([]);
  });

  it("treats the .env.example placeholders and blanks as unset", () => {
    expect(
      getConfiguredSocialProviders(ALL, {
        APPLE_CLIENT_ID: "<your-apple-client-id>",
        APPLE_CLIENT_SECRET: "<your-apple-client-secret>",
        GITHUB_CLIENT_ID: "  ",
        GITHUB_CLIENT_SECRET: "secret",
      }),
    ).toEqual([]);
  });

  it("keeps the configured order", () => {
    expect(
      getConfiguredSocialProviders(
        [SocialProvider.GITHUB, SocialProvider.APPLE],
        {
          APPLE_CLIENT_ID: "a",
          APPLE_CLIENT_SECRET: "a",
          GITHUB_CLIENT_ID: "g",
          GITHUB_CLIENT_SECRET: "g",
        },
      ),
    ).toEqual([SocialProvider.GITHUB, SocialProvider.APPLE]);
  });
});
