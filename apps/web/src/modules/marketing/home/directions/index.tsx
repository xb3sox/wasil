import { getSession } from "~/lib/auth/server";
import { getLocale, getTranslation } from "~/lib/i18n";

import { AtlasDirection } from "./atlas";
import { CutsDirection } from "./cuts";
import { MotionIsland } from "./motion-island";
import { RouteDirection } from "./route";

export const DIRECTIONS = ["1", "2", "3"] as const;
export type Direction = (typeof DIRECTIONS)[number];

export const isDirection = (value: unknown): value is Direction =>
  typeof value === "string" && DIRECTIONS.some((item) => item === value);

/**
 * Dev-only replacements for the hero and the two sections after it, picked
 * with `?direction=1|2|3` until the owner chooses one (#271 follow-up).
 */
export const LandingDirection = async ({
  direction,
}: {
  direction: Direction;
}) => {
  const [{ t }, session, locale] = await Promise.all([
    getTranslation({ ns: "marketing" }),
    getSession(),
    getLocale(),
  ]);

  return (
    <>
      <MotionIsland />
      {direction === "1" && <RouteDirection t={t} session={session} />}
      {direction === "2" && (
        <CutsDirection t={t} session={session} locale={locale} />
      )}
      {direction === "3" && <AtlasDirection t={t} session={session} />}
    </>
  );
};
