import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { getTranslation } from "~/lib/i18n";
import { OG_IMAGE_SIZE } from "~/lib/seo";
import { ogNameLayout } from "~/modules/agents/lib/hosted-page";

/**
 * Brand-true share image, one per language (1200x630): mark and wordmark,
 * the localized hero headline and its eyebrow. Colors are the light-theme
 * brand tokens from docs/BRAND.md (paper, ink, indigo) in sRGB.
 *
 * English is drawn by ImageResponse (Satori). Arabic is a committed PNG
 * rendered in a real browser (`node scripts/generate-og-ar.mjs`):
 * Satori joins Arabic letters but orders the words wrongly, and a broken
 * Arabic card is worse than a static one.
 */

const PAPER = "#fafaf7";
const INK = "#171f28";
const INDIGO = "#395097";
const BORDER = "#dfded8";
const ACCENT = "#e9eefc";

/**
 * IBM Plex Sans Arabic Bold (SIL OFL 1.1, see IBMPlexSansArabic-OFL.txt):
 * covers Arabic and Latin, so one file serves both languages. Loaded once.
 */
const font = readFile(
  join(process.cwd(), "src/assets/fonts/IBMPlexSansArabic-Bold.ttf"),
);

/** The brand mark (icon.svg) as an inline element. */
const Mark = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64">
    <rect width="64" height="64" rx="15" fill={INDIGO} />
    <rect x="13" y="15" width="38" height="27" rx="13" fill="#ffffff" />
    <path fill="#ffffff" d="M26.5 40.5 L32 50.5 L37.5 40.5 Z" />
    <circle cx="24.5" cy="28.5" r="3.4" fill={INDIGO} />
    <circle cx="39.5" cy="28.5" r="3.4" fill={INDIGO} />
    <path
      d="M24.5 28.5 H39.5"
      stroke={INDIGO}
      strokeWidth="3.2"
      strokeLinecap="round"
    />
  </svg>
);

const staticArabic = readFile(join(process.cwd(), "src/assets/og/og-ar.png"));

export const renderOgImage = async (locale: string) => {
  if (locale === "ar") {
    return new Response(new Uint8Array(await staticArabic), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  }

  const { t } = await getTranslation({ locale, ns: "marketing" });

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: PAPER,
        color: INK,
        padding: "64px 80px",
        fontFamily: "Plex",
        borderTop: `14px solid ${INDIGO}`,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          gap: 20,
        }}
      >
        <Mark size={72} />
        <div style={{ display: "flex", fontSize: 52, color: INDIGO }}>
          {t("product.title")}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 28,
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: 76,
            lineHeight: 1.25,
            maxWidth: 1000,
          }}
        >
          {t("landing.hero.title")}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: 30,
            color: INDIGO,
            background: ACCENT,
            border: `2px solid ${BORDER}`,
            borderRadius: 999,
            padding: "10px 28px",
          }}
        >
          {t("landing.hero.eyebrow")}
        </div>
      </div>
    </div>,
    {
      ...OG_IMAGE_SIZE,
      fonts: [
        {
          name: "Plex",
          data: await font,
          style: "normal",
          weight: 700,
        },
      ],
    },
  );
};

/**
 * Share image of a hosted chat link: the agent's name under the brand mark.
 * Each word is its own box (see `ogNameLayout`) so Arabic names read in
 * order. Falls back to the site card when the agent is unknown.
 */
export const renderHostedAgentOgImage = async (
  locale: string,
  agentName: string | undefined,
) => {
  if (!agentName) return renderOgImage(locale);
  const { words, isRtl } = ogNameLayout(agentName);
  const { t } = await getTranslation({ locale, ns: "marketing" });

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        gap: 48,
        background: PAPER,
        color: INK,
        padding: "64px 80px",
        fontFamily: "Plex",
        borderTop: `14px solid ${INDIGO}`,
      }}
    >
      <Mark size={120} />
      <div
        style={{
          display: "flex",
          flexDirection: isRtl ? "row-reverse" : "row",
          flexWrap: "wrap",
          justifyContent: "center",
          fontSize: 80,
          lineHeight: 1.25,
          maxWidth: 1040,
          textAlign: "center",
        }}
      >
        {words.map((word, index) => (
          <span
            key={`${index}-${word}`}
            style={{ display: "flex", margin: "0 14px" }}
          >
            {word}
          </span>
        ))}
      </div>
      {/* One word in both languages, so safe to draw. */}
      <div style={{ display: "flex", fontSize: 36, color: INDIGO }}>
        {t("product.title")}
      </div>
    </div>,
    {
      ...OG_IMAGE_SIZE,
      fonts: [
        {
          name: "Plex",
          data: await font,
          style: "normal",
          weight: 700,
        },
      ],
    },
  );
};
