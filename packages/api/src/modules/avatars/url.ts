import { env as storageEnv } from "@workspace/storage/env";
import { getPublicUrl } from "@workspace/storage/server";

import { AVATAR_PATH_PREFIX } from "../../lib/avatar";
import { AVATAR_ROUTE } from "./router";

/**
 * The URL saved as a user avatar or organization logo. A public bucket
 * serves the object directly (unchanged behaviour); a private one goes
 * through the app route, which redirects to a signed URL. Both URLs contain
 * `/avatars/<owner>/`, so `getAvatarPath` reads the key back from either.
 */
export const getAvatarUrl = async ({
  path,
}: {
  path: string;
}): Promise<{ url: string }> => {
  if (storageEnv.S3_PUBLIC_READ) return getPublicUrl({ path });

  const key = path.slice(`${AVATAR_PATH_PREFIX}/`.length);
  return { url: `${AVATAR_ROUTE}/${key}` };
};
