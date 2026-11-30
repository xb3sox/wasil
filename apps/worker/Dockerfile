FROM node:24-alpine

WORKDIR /app

ENV NODE_OPTIONS="--max-old-space-size=512"

RUN corepack enable

COPY . .

RUN pnpm install --frozen-lockfile --prod=false --filter @workspace/worker...

ENV NODE_ENV=production

USER node

# The worker touches this file every 15s while running and stops on shutdown.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "const s=require('fs').statSync(require('path').join(require('os').tmpdir(),'wasil-worker.alive'));process.exit(Date.now()-s.mtimeMs<60000?0:1)"]

# The worker drains for up to 30s after SIGTERM, then closes its DB pool:
# run it with a stop grace period above that (docker run --stop-timeout 45,
# compose stop_grace_period: 45s); Docker's 10s default kills it mid-drain.
# Node runs as PID 1 so SIGTERM reaches the worker's drain handler directly
# (a pnpm launcher in between may not forward it).
WORKDIR /app/apps/worker
CMD ["node", "--import", "tsx", "src/cli.ts"]
