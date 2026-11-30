import "@workspace/api/startup-guard";
import { logger } from "@workspace/shared/logger";

import { startWorkerLoop } from "./index";

async function main() {
  const controller = new AbortController();

  const handleShutdown = (sig: string) => {
    logger.info({ signal: sig }, "Shutting down Relluma ingestion worker");
    controller.abort();
  };

  process.on("SIGINT", () => handleShutdown("SIGINT"));
  process.on("SIGTERM", () => handleShutdown("SIGTERM"));

  logger.info("Starting Relluma background ingestion worker");
  const result = await startWorkerLoop({ signal: controller.signal });
  logger.info(
    { processedCount: result.processedCount },
    "Relluma ingestion worker stopped",
  );
}

main().catch((error: unknown) => {
  logger.error({ error }, "Ingestion worker exited with error");
  process.exitCode = 1;
});
