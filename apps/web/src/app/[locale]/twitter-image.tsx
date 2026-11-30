import { renderOgImage } from "~/lib/og-image";

// Literals on purpose: Next reads these statically. Keep in sync with OG_IMAGE_SIZE.
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  return renderOgImage((await params).locale);
}
