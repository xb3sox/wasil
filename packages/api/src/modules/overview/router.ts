import { Hono } from "hono";
import * as z from "zod";

import { enforceAuth, enforceMembership, validate } from "../../middleware";
import { getWorkspaceOverview, OVERVIEW_PERIODS } from "./service";

import type { User } from "@workspace/auth";

const overviewQuerySchema = z.object({
  days: z.coerce.number().pipe(z.literal(OVERVIEW_PERIODS)).default(7),
});

/** Workspace Home and Analytics numbers: read-only, any member. */
export const overviewRouter = new Hono<{ Variables: { user: User } }>()
  .use(enforceAuth)
  .get(
    "/",
    (c, next) =>
      enforceMembership({ organizationId: c.req.param("id") ?? "" })(c, next),
    validate("query", overviewQuerySchema),
    async (c) => {
      // Member-only data (contact names): never stored by a shared cache.
      c.header("cache-control", "private, no-store");
      return c.json(
        await getWorkspaceOverview(
          c.req.param("id") ?? "",
          c.req.valid("query").days,
        ),
      );
    },
  );
