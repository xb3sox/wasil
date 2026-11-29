import { after } from "next/server";

import { appRouter } from "@workspace/api";

// Same as hono/vercel `handle`, plus an execution context whose `waitUntil`
// is Next.js `after`, so post-response work (WhatsApp AI turns) is kept alive
// until it finishes.
const executionCtx: NonNullable<Parameters<typeof appRouter.fetch>[2]> = {
  waitUntil: (promise) => after(() => promise),
  passThroughOnException: () => undefined,
  props: undefined,
};

const handler = (req: Request) => appRouter.fetch(req, undefined, executionCtx);

export {
  handler as GET,
  handler as POST,
  handler as OPTIONS,
  handler as PUT,
  handler as PATCH,
  handler as DELETE,
  handler as HEAD,
};
