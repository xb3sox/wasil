import { pathsConfig } from "~/config/paths";

/** The share link of a demo (issue #580), without the locale prefix. */
export const demoPath = (token: string) =>
  `${pathsConfig.marketing.demo.index}/${encodeURIComponent(token)}`;

/**
 * Signup for a claim: back to the demo page afterwards; the UTM labels
 * credit the demo in the signup source (#564).
 */
export const demoClaimPath = (token: string) => {
  const query = new URLSearchParams({
    redirectTo: demoPath(token),
    utm_source: "demo",
    utm_campaign: "claim",
  });
  return `${pathsConfig.auth.register}?${query}`;
};
