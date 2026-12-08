/**
 * Child "worker" for the crash test: starts one follow-up, prints WAITING once
 * the run is parked on its 2-day wait, then idles until it is SIGKILLed.
 */
import { isDbosRunWaiting, launchDbosEngine } from "./dbos-engine";

const [url, conversationId] = process.argv.slice(2);
if (!url || !conversationId)
  throw new Error(
    "usage: dbos-worker-child <systemDatabaseUrl> <conversationId>",
  );

const engine = await launchDbosEngine({
  systemDatabaseUrl: url,
  sendsPerPeriod: 2,
  periodSec: 60,
});
const { runId } = await engine.startFollowUp({
  workspaceId: `ws-${conversationId}`,
  conversationId,
  text: "Hi, your order is ready",
  followUpText: "Just checking in",
  waitMs: 2 * 24 * 60 * 60 * 1000,
});
while (!(await isDbosRunWaiting(runId))) {
  await new Promise((resolve) => setTimeout(resolve, 25));
}
process.stdout.write(`WAITING ${runId}\n`);
setInterval(() => undefined, 60_000);
