"use client";

import { useHeadlessConsentUI } from "@c15t/nextjs/headless";
import dynamic from "next/dynamic";

/**
 * The c15t banner in its own chunk (#97): it loads only while the banner is
 * shown (no choice stored yet), so returning visitors skip its code. The
 * server still renders it for a first visit, so it paints without waiting.
 */
const Banner = dynamic(() =>
  import("@c15t/nextjs").then((module) => module.ConsentBanner),
);

export function LazyConsentBanner() {
  const { banner } = useHeadlessConsentUI();
  if (!banner.isVisible) return null;
  return (
    <Banner
      hideBranding
      legalLinks={["privacyPolicy", "cookiePolicy"]}
      layout={["customize", ["reject", "accept"]]}
    />
  );
}
