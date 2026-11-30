import { Hono } from "hono";
import { statusMonitor } from "hono-status-monitor";

import { db } from "@workspace/db/server";
import { NodeEnv } from "@workspace/shared/constants";

import { env } from "./env";
import { enforceAdmin, enforceAuth } from "./middleware";

import type { User } from "@workspace/auth";

const log = console.log;
console.log = () => {};

export const monitor: ReturnType<typeof statusMonitor> = statusMonitor({
  healthCheck: async () => {
    const start = performance.now();
    await db.execute(`SELECT 1`);
    return {
      connected: true,
      latencyMs: performance.now() - start,
    };
  },
});

console.log = log;

/**
 * `GET /api/status`: the monitor's metrics as JSON (host, memory, load,
 * route stats, database health). Open in local development only; anywhere
 * else it needs a signed-in global admin. The library's HTML dashboard is
 * not served: it loads Chart.js from a CDN without integrity checks.
 */
export const statusRouter = new Hono<{ Variables: { user: User } }>()
  .use(async (c, next) => {
    if (env.NODE_ENV === NodeEnv.DEVELOPMENT) {
      await next();
      return;
    }
    await enforceAuth(c, async () => {
      await enforceAdmin(c, next);
    });
  })
  .get("/", async (c) =>
    c.json({
      snapshot: await monitor.getMetrics(),
      charts: monitor.getCharts(),
    }),
  );

/** `GET /api/health`: public liveness probe for load balancers and E2E. */
export const healthRouter = new Hono().get("/", (c) =>
  c.json({ status: "ok" }),
);
