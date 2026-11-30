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

CMD ["pnpm", "--filter", "@workspace/worker", "start"]
