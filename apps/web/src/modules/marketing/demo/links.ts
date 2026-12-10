import { pathsConfig } from "~/config/paths";

/** The share link of a demo (issue #580), without the locale prefix. */
export const demoPath = (token: string) =>
  `${pathsConfig.marketing.demo.index}/${encodeURIComponent(token)}`;

/**
 * The demo page with its claim secret (sales mode hands this to the store
 * owner); the plain share link only chats.
 */
export const demoClaimLinkPath = (token: string, key?: string | null) =>
  key ? `${demoPath(token)}?${new URLSearchParams({ key })}` : demoPath(token);

/** The httpOnly cookie that keeps the claim secret for the demo's creator. */
export const demoClaimCookie = (token: string) =>
  `demo_claim_${token.replace(/[^\w-]/g, "")}`;

/**
 * Signup for a claim: back to the demo page afterwards; the UTM labels
 * credit the demo in the signup source (#564).
 */
export const demoClaimPath = (token: string, key?: string | null) => {
  const query = new URLSearchParams({
    redirectTo: demoClaimLinkPath(token, key),
    utm_source: "demo",
    utm_campaign: "claim",
  });
  return `${pathsConfig.auth.register}?${query}`;
};
